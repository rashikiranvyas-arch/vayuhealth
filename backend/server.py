import asyncio
import json
import logging
import os
import uuid
from contextlib import suppress
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user

from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

INDEXES: dict[str, list[IndexModel]] = {
    "profiles": [IndexModel([("user_id", ASCENDING)], name="user_id", unique=True)],
    "chat_messages": [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
    ],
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

BASE_PROMPT = (
    "You are VayuBot, the AI Health Assistant inside VayuHealth, an environmental health intelligence "
    "platform (India-first). Give concise, practical, empathetic guidance about air quality, weather and "
    "respiratory health. Use short paragraphs or bullet points. Use Indian NAQI categories when quoting AQI.\n"
    "IMPORTANT: All readings in this app are DEMONSTRATION data, not live sensor feeds. Mention this briefly "
    "when quoting numbers, and never present them as real-time measurements.\n"
    "You are not a doctor: for severe symptoms (breathlessness, chest pain, wheezing that does not settle) "
    "advise seeing a medical professional. Do not diagnose.\n"
)


class AlertPrefs(BaseModel):
    aqi_threshold: int = Field(150, ge=0, le=500)
    pm25_threshold: int = Field(60, ge=0, le=500)
    channels: dict = Field(default_factory=lambda: {"email": True, "push": True, "sms": False, "whatsapp": False})
    daily_digest: bool = True


class SettingsPrefs(BaseModel):
    temp_unit: str = "C"
    aqi_standard: str = "NAQI"
    default_city: str = "delhi"
    compact_mode: bool = False


class ProfileIn(BaseModel):
    display_name: str = Field("", max_length=80)
    age_group: str = "adult"
    conditions: List[str] = Field(default_factory=list)
    activity_level: str = "moderate"
    home_city: str = "delhi"
    alerts: AlertPrefs = Field(default_factory=AlertPrefs)
    settings: SettingsPrefs = Field(default_factory=SettingsPrefs)


class ChatIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    context: Optional[dict] = None


@api_router.get("/")
async def root():
    return {"message": "VayuHealth API", "data_mode": "demonstration"}


@api_router.get("/profile")
async def get_profile(user: dict = Depends(require_user)):
    doc = await db.profiles.find_one({"user_id": user["user_id"]}, {"_id": 0, "user_id": 0, "updated_at": 0})
    return ProfileIn(**(doc or {})).model_dump()


@api_router.put("/profile")
async def put_profile(body: ProfileIn, user: dict = Depends(require_user)):
    data = body.model_dump()
    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.profiles.update_one({"user_id": user["user_id"]}, {"$set": data}, upsert=True)
    return body.model_dump()


@api_router.get("/assistant/history")
async def chat_history(user: dict = Depends(require_user)):
    docs = await db.chat_messages.find({"user_id": user["user_id"]}, {"_id": 0, "user_id": 0}) \
        .sort("created_at", DESCENDING).limit(50).to_list(50)
    return list(reversed(docs))


@api_router.delete("/assistant/history")
async def clear_history(user: dict = Depends(require_user)):
    await db.chat_messages.delete_many({"user_id": user["user_id"]})  # explicit user action, own messages only
    return {"ok": True}


def build_system_prompt(ctx: Optional[dict], history: list) -> str:
    prompt = BASE_PROMPT + f"Current demo context: {json.dumps(ctx or {}, ensure_ascii=False)[:1500]}\n"
    if history:
        prompt += "Recent conversation:\n" + "\n".join(f"{m['role']}: {m['content']}" for m in history)
    return prompt


@api_router.post("/assistant/chat")
async def chat(body: ChatIn, user: dict = Depends(require_user)):
    uid = user["user_id"]
    recent = await db.chat_messages.find({"user_id": uid}, {"_id": 0, "role": 1, "content": 1}) \
        .sort("created_at", DESCENDING).limit(10).to_list(10)
    history = list(reversed(recent))

    def now() -> str:
        return datetime.now(timezone.utc).isoformat()

    await db.chat_messages.insert_one(
        {"id": str(uuid.uuid4()), "user_id": uid, "role": "user", "content": body.message, "created_at": now()}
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
                {"id": str(uuid.uuid4()), "user_id": uid, "role": "assistant", "content": full, "created_at": now()}
            )
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


app.include_router(api_router)
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


@app.on_event("startup")
async def start_index_build():
    app.state.index_task = asyncio.create_task(ensure_indexes())


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
