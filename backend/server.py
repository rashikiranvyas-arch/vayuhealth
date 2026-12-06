import asyncio
import json
import logging
import os
import uuid
from contextlib import suppress
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.errors import DuplicateKeyError
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from auth_utils import (  # noqa: E402
    COOKIE_NAME, LoginIn, NotificationPrefs, PreferencesUpdate, ProfileUpdate, RegisterIn,
    check_lock, clear_fails, clear_session_cookie, decode_token, hash_password, record_fail,
    set_session_cookie, verify_password,
)
from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone  # noqa: E402
from environment import build_router as build_environment_router  # noqa: E402
import billing  # noqa: E402
import business  # noqa: E402
import care  # noqa: E402
import geo  # noqa: E402
import places  # noqa: E402
import route  # noqa: E402
import stations  # noqa: E402

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
    ],
    "user_profiles": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "user_preferences": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "station_observations": [
        IndexModel([("uid", ASCENDING), ("hour", DESCENDING)], name="uid_hour", unique=True),
        IndexModel([("lat", ASCENDING), ("lng", ASCENDING)], name="geo"),
        IndexModel([("created_at", ASCENDING)], name="ttl", expireAfterSeconds=3 * 24 * 3600),
    ],
    "chat_messages": [IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")],
    "saved_places": [IndexModel([("user_id", ASCENDING), ("kind", ASCENDING)], name="user_kind", unique=True)],
    "organizations": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("owner_id", ASCENDING)], name="owner", unique=True)],
    "facilities": [IndexModel([("org_id", ASCENDING)], name="org", unique=True), IndexModel([("lat", ASCENDING), ("lng", ASCENDING)], name="geo")],
    "workplaces": [IndexModel([("org_id", ASCENDING)], name="org")],
    "subscriptions": [IndexModel([("org_id", ASCENDING), ("period_end", DESCENDING)], name="org_end"),
                      IndexModel([("order_id", ASCENDING)], name="order", unique=True, partialFilterExpression={"order_id": {"$type": "string"}})],
    "payment_orders": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("provider", ASCENDING), ("provider_order_id", ASCENDING)], name="provider_order")],
    "facility_stats": [IndexModel([("facility_id", ASCENDING), ("date", ASCENDING)], name="fac_date", unique=True)],
    "care_search_stats": [IndexModel([("cell", ASCENDING), ("date", ASCENDING)], name="cell_date", unique=True)],
    "osm_cache": [IndexModel([("key", ASCENDING)], name="key", unique=True)],
    "care_dedupe": [IndexModel([("at", ASCENDING)], name="ttl", expireAfterSeconds=2 * 86400)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logging.getLogger(__name__).error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI()
api_router = APIRouter(prefix="/api")

LLM_MODEL = ("anthropic", "claude-sonnet-5-5")
DUMMY_HASH = "$2b$12$N6YPzXL7CyXq3bFOJvk8CetjDSUfu1gdk6qpaBJ/T4b1bs3mP8EpO"

BASE_PROMPT = (
    "You are VayuBot, the AI Health Assistant inside VayuHealth, an environmental health intelligence "
    "platform (India-first). Give concise, practical, empathetic guidance about air quality, weather and "
    "respiratory health. Use short paragraphs or bullet points. Use Indian NAQI categories when quoting AQI.\n"
    "IMPORTANT: The context fields data_mode and data_source say whether the numbers are live (Open-Meteo atmospheric model or WAQI "
    "station) or demonstration data. Air quality from Open-Meteo is a model estimate, not a ground sensor. When "
    "quoting numbers, say briefly which kind they are; never call demonstration data live or official.\n"
    "You are not a doctor: for severe symptoms (breathlessness, chest pain, wheezing that does not settle) "
    "advise seeing a medical professional. Do not diagnose.\n"
)


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt) -> Optional[str]:
    return dt.isoformat() if isinstance(dt, datetime) else dt


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    msgs = []
    for e in exc.errors():
        field = ".".join(str(p) for p in e["loc"] if p != "body")
        msg = e["msg"].removeprefix("Value error, ")
        msgs.append(msg if e["type"] == "value_error" else f"{field}: {msg}" if field else msg)
    return JSONResponse(status_code=422, content={"detail": msgs[0] if msgs else "Invalid input", "errors": msgs})


async def require_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not signed in")
    user_id = decode_token(token)
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="Account not found")
    return {"user_id": user_id, "user": user}


def public_user(u: dict) -> dict:
    return {"id": u["id"], "full_name": u["full_name"], "email": u["email"], "role": u["role"], "created_at": iso(u["created_at"]),
            "is_admin": business.is_admin(u["email"])}


def default_profile(user_id: str) -> dict:
    t = now()
    return {"user_id": user_id, "profile_image": "", "phone": "", "country": "India", "state": "", "city": "",
            "preferred_location": "delhi", "age_group": "adult", "conditions": [], "activity_level": "moderate",
            "account_preferences": {}, "created_at": t, "updated_at": t}


def default_preferences(user_id: str) -> dict:
    t = now()
    return {"user_id": user_id, "temp_unit": "C", "aqi_unit": "NAQI", "language": "en",
            "notifications": NotificationPrefs().model_dump(), "created_at": t, "updated_at": t}


async def load_profile(user: dict) -> dict:
    doc = await db.user_profiles.find_one({"user_id": user["id"]}, {"_id": 0}) or default_profile(user["id"])
    doc.pop("created_at", None)
    doc["updated_at"] = iso(doc.get("updated_at"))
    return {**doc, "full_name": user["full_name"], "email": user["email"]}


async def load_preferences(user_id: str) -> dict:
    doc = await db.user_preferences.find_one({"user_id": user_id}, {"_id": 0}) or default_preferences(user_id)
    doc.pop("created_at", None)
    doc["updated_at"] = iso(doc.get("updated_at"))
    return doc


class ChatIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    context: Optional[dict] = None


@api_router.get("/")
async def root():
    return {"message": "VayuHealth API"}


@api_router.post("/auth/register", status_code=201)
async def register(body: RegisterIn, response: Response):
    email = body.email.lower()
    if await db.users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    t = now()
    user = {"id": str(uuid.uuid4()), "full_name": body.full_name, "email": email,
            "password_hash": await hash_password(body.password), "role": "user", "created_at": t, "updated_at": t}
    try:
        await db.users.insert_one(dict(user))
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    await db.user_profiles.update_one({"user_id": user["id"]}, {"$setOnInsert": default_profile(user["id"])}, upsert=True)
    await db.user_preferences.update_one({"user_id": user["id"]}, {"$setOnInsert": default_preferences(user["id"])}, upsert=True)
    set_session_cookie(response, user["id"])
    return {"user": public_user(user)}


@api_router.post("/auth/login")
async def login(body: LoginIn, response: Response):
    email = body.email.lower()
    check_lock(email)
    user = await db.users.find_one({"email": email}, {"_id": 0})
    ok = await verify_password(body.password, user["password_hash"] if user else DUMMY_HASH)
    if not user or not ok:
        record_fail(email)
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    clear_fails(email)
    set_session_cookie(response, user["id"])
    return {"user": public_user(user)}


@api_router.post("/auth/logout")
async def logout(response: Response):
    clear_session_cookie(response)
    return {"ok": True}


@api_router.get("/auth/me")
async def me(ctx: dict = Depends(require_user)):
    return {"user": public_user(ctx["user"])}


@api_router.get("/me/profile")
async def get_profile(ctx: dict = Depends(require_user)):
    return await load_profile(ctx["user"])


@api_router.put("/me/profile")
async def put_profile(body: ProfileUpdate, ctx: dict = Depends(require_user)):
    uid = ctx["user_id"]
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    t = now()
    if "full_name" in data:
        await db.users.update_one({"id": uid}, {"$set": {"full_name": data.pop("full_name"), "updated_at": t}})
    if data:
        await db.user_profiles.update_one(
            {"user_id": uid},
            {"$set": {**data, "updated_at": t}, "$setOnInsert": {k: v for k, v in default_profile(uid).items() if k not in data and k != "updated_at"}},
            upsert=True,
        )
    user = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})
    return await load_profile(user)


@api_router.get("/me/preferences")
async def get_preferences(ctx: dict = Depends(require_user)):
    return await load_preferences(ctx["user_id"])


@api_router.put("/me/preferences")
async def put_preferences(body: PreferencesUpdate, ctx: dict = Depends(require_user)):
    uid = ctx["user_id"]
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if data:
        await db.user_preferences.update_one(
            {"user_id": uid},
            {"$set": {**data, "updated_at": now()}, "$setOnInsert": {k: v for k, v in default_preferences(uid).items() if k not in data and k != "updated_at"}},
            upsert=True,
        )
    return await load_preferences(uid)


class DeleteAccountIn(BaseModel):
    password: str = Field(..., min_length=1, max_length=200)


@api_router.delete("/me")
async def delete_account(body: DeleteAccountIn, response: Response, ctx: dict = Depends(require_user)):
    uid = ctx["user_id"]
    doc = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 1})
    if not doc or not await verify_password(body.password, doc["password_hash"]):
        raise HTTPException(status_code=403, detail="Incorrect password")
    for coll in ("chat_messages", "user_preferences", "user_profiles", "saved_places"):
        await db[coll].delete_many({"user_id": uid})  # explicit user-confirmed account deletion, own data only
    org = await db.organizations.find_one({"owner_id": uid}, {"_id": 0, "id": 1})
    if org:  # business profile, facility listing and workplaces; payment and subscription records are kept for accounting
        await db.facilities.delete_many({"org_id": org["id"]})
        await db.workplaces.delete_many({"org_id": org["id"]})
        await db.organizations.delete_one({"id": org["id"]})
    await db.users.delete_one({"id": uid})
    clear_session_cookie(response)
    return {"ok": True}


@api_router.get("/assistant/history")
async def chat_history(ctx: dict = Depends(require_user)):
    docs = await db.chat_messages.find({"user_id": ctx["user_id"]}, {"_id": 0, "user_id": 0}) \
        .sort("created_at", DESCENDING).limit(50).to_list(50)
    return list(reversed(docs))


@api_router.delete("/assistant/history")
async def clear_history(ctx: dict = Depends(require_user)):
    await db.chat_messages.delete_many({"user_id": ctx["user_id"]})  # explicit user action, own messages only
    return {"ok": True}


def build_system_prompt(ctx: Optional[dict], history: list) -> str:
    prompt = BASE_PROMPT + f"Current demo context: {json.dumps(ctx or {}, ensure_ascii=False)[:1500]}\n"
    if history:
        prompt += "Recent conversation:\n" + "\n".join(f"{m['role']}: {m['content']}" for m in history)
    return prompt


@api_router.post("/assistant/chat")
async def chat(body: ChatIn, ctx: dict = Depends(require_user)):
    uid = ctx["user_id"]
    recent = await db.chat_messages.find({"user_id": uid}, {"_id": 0, "role": 1, "content": 1}) \
        .sort("created_at", DESCENDING).limit(10).to_list(10)
    history = list(reversed(recent))
    await db.chat_messages.insert_one(
        {"id": str(uuid.uuid4()), "user_id": uid, "role": "user", "content": body.message, "created_at": now().isoformat()}
    )

    async def event_stream():
        full = ""
        try:
            llm = LlmChat(
                api_key=os.environ["EMERGENT_LLM_KEY"],
                session_id=f"vayu-{uid}-{uuid.uuid4().hex[:8]}",
                system_message=build_system_prompt(body.context, history),
            ).with_model(*LLM_MODEL)
            async for ev in llm.stream_message(UserMessage(text=body.message)):
                if isinstance(ev, TextDelta):
                    full += ev.content
                    yield f"data: {json.dumps({'delta': ev.content})}\n\n"
                elif isinstance(ev, StreamDone):
                    break
        except Exception as exc:
            logging.getLogger(__name__).error("assistant chat failed: %s", exc)
            if not full:
                yield f"data: {json.dumps({'error': 'The assistant is unavailable right now. Please try again.'})}\n\n"
        if full:
            await db.chat_messages.insert_one(
                {"id": str(uuid.uuid4()), "user_id": uid, "role": "assistant", "content": full, "created_at": now().isoformat()}
            )
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


app.include_router(api_router)
app.include_router(build_environment_router(require_user, db))
app.include_router(stations.build_router(require_user, db))
app.include_router(geo.build_router(require_user))
app.include_router(places.build_router(require_user, db))
app.include_router(route.build_router(require_user))
business_router, admin_router, get_org = business.build_router(require_user, db)
app.include_router(business_router)
app.include_router(admin_router)
app.include_router(billing.build_router(require_user, db, get_org))
app.include_router(care.build_router(require_user, db))
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


@app.on_event("startup")
async def start_index_build():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    app.state.poll_task = asyncio.create_task(stations.poll_loop(db))


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    app.state.poll_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
