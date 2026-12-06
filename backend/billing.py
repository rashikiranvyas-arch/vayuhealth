"""Subscription plans, prepaid periods and payments (Razorpay or Cashfree, the owner's own accounts).

Prepaid model: each purchase is a one-time order for a 30-day or 365-day period. Renewals stack after the
current period. Amounts always come from PLANS on the server, never from the browser."""

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

logger = logging.getLogger(__name__)

CURRENCY = "INR"
LAUNCH_PERIODS = 3  # first 3 monthly periods per organisation are charged at the launch price
PERIOD_DAYS = {"monthly": 30, "annual": 365}
EXPIRING_DAYS = 7
PLANS = {
    "doctor": {
        "id": "doctor", "name": "Individual Doctor / Dispensary", "audience": "healthcare", "org_types": ["doctor", "dispensary"],
        "monthly": 49900, "launch_monthly": 29900, "annual": 499000,
        "limits": {"service_radius_km": 10, "workplaces": 0, "workers": 0},
        "features": ["Verified listing for nearby users (after admin approval)", "Service area AQI, PM2.5 & PM10 trends (10 km)",
                     "5-day model forecast and demand indicator", "Listing visibility statistics"],
    },
    "clinic": {
        "id": "clinic", "name": "Clinic / Hospital", "audience": "healthcare", "org_types": ["clinic", "respiratory_clinic", "hospital"],
        "monthly": 299900, "launch_monthly": 199900, "annual": 2999000,
        "limits": {"service_radius_km": 25, "workplaces": 0, "workers": 0},
        "features": ["Everything in the Doctor plan", "Wider 25 km service area", "Neighbourhood station ranking and model cells",
                     "Priority placement among verified listings", "Downloadable area report (CSV)"],
    },
    "corporate": {
        "id": "corporate", "name": "Corporate / Industrial", "audience": "corporate", "org_types": ["company"],
        "monthly": 999900, "launch_monthly": 499900, "annual": 9999000,
        "limits": {"service_radius_km": 0, "workplaces": 5, "workers": 2000},
        "features": ["Up to 5 workplace locations and 2,000 workers", "Workplace AQI, PM2.5 & PM10 monitoring", "Shift-wise exposure reports",
                     "Hourly and daily risk forecasts", "Worker pollution alerts", "Downloadable company reports (CSV)"],
    },
}
ORG_TYPE_PLAN = {t: p["id"] for p in PLANS.values() for t in p["org_types"]}


def now() -> datetime:
    return datetime.now(timezone.utc)


def ts(dt: datetime) -> str:
    """Fixed-width UTC ISO string so stored values compare correctly as strings."""
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S+00:00")


def parse_ts(s: str) -> datetime:
    return datetime.fromisoformat(s)


def plan_for_org(org: dict) -> dict:
    return PLANS[ORG_TYPE_PLAN[org["org_type"]]]


def price_for(plan: dict, billing: str, launch_used: int) -> tuple[int, str]:
    if billing == "annual":
        return plan["annual"], "standard"
    if launch_used < LAUNCH_PERIODS:
        return plan["launch_monthly"], "launch"
    return plan["monthly"], "standard"


async def launch_used(db, org_id: str) -> int:
    return await db.subscriptions.count_documents({"org_id": org_id, "price_type": "launch", "status": {"$ne": "cancelled"}})


async def subscription_state(db, org: Optional[dict]) -> dict:
    if not org:
        return {"status": "none"}
    t = ts(now())
    subs = await db.subscriptions.find({"org_id": org["id"], "status": {"$ne": "cancelled"}}, {"_id": 0}).sort("period_end", -1).to_list(200)
    plan = plan_for_org(org)
    base = {"plan": plan["id"], "plan_name": plan["name"], "limits": plan["limits"], "history_count": len(subs)}
    if not subs:
        return {**base, "status": "none"}
    current = next((s for s in subs if s["period_start"] <= t < s["period_end"]), None)
    latest_end = subs[0]["period_end"]
    if not current:
        upcoming = next((s for s in reversed(subs) if s["period_start"] > t), None)
        if upcoming:
            current = upcoming
        else:
            return {**base, "status": "expired", "ends_at": latest_end, "days_left": 0, "billing": subs[0]["billing"]}
    days_left = max(0, (parse_ts(latest_end) - now()).total_seconds() / 86400)
    status = "expiring" if days_left <= EXPIRING_DAYS else "active"
    return {**base, "status": status, "ends_at": latest_end, "current_period_end": current["period_end"], "days_left": round(days_left, 1),
            "billing": current["billing"], "source": current["source"], "started_at": min(s["period_start"] for s in subs if s["period_end"] > t)}


def is_active(state: dict) -> bool:
    return state.get("status") in ("active", "expiring")


async def add_period(db, org_id: str, plan_id: str, billing: str, source: str, amount_paise: int, price_type: str,
                     order_id: Optional[str] = None, note: str = "", granted_by: Optional[str] = None) -> dict:
    t = ts(now())
    latest = await db.subscriptions.find_one({"org_id": org_id, "status": {"$ne": "cancelled"}, "period_end": {"$gt": t}}, {"_id": 0}, sort=[("period_end", -1)])
    start = parse_ts(latest["period_end"]) if latest else now()
    doc = {"id": str(uuid.uuid4()), "org_id": org_id, "plan": plan_id, "billing": billing, "period_start": ts(start),
           "period_end": ts(start + timedelta(days=PERIOD_DAYS[billing])), "source": source, "order_id": order_id,
           "amount_paise": amount_paise, "currency": CURRENCY, "price_type": price_type, "status": "paid" if source != "admin" else "granted",
           "note": note, "granted_by": granted_by, "created_at": t}
    await db.subscriptions.insert_one(dict(doc))
    return doc


async def fulfil(db, order: dict, provider_payment_id: Optional[str]) -> bool:
    """Mark the order paid exactly once and add its subscription period. Returns True if this call fulfilled it."""
    res = await db.payment_orders.find_one_and_update(
        {"id": order["id"], "status": {"$ne": "paid"}},
        {"$set": {"status": "paid", "provider_payment_id": provider_payment_id, "paid_at": ts(now())}},
        projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if not res:
        return False
    await add_period(db, res["org_id"], res["plan"], res["billing"], res["provider"], res["amount_paise"], res["price_type"], order_id=res["id"])
    return True


# ---------------------------------------------------------------- providers
def configured() -> dict:
    env = os.environ.get
    return {"razorpay": bool(env("RAZORPAY_KEY_ID", "").strip() and env("RAZORPAY_KEY_SECRET", "").strip()),
            "cashfree": bool(env("CASHFREE_CLIENT_ID", "").strip() and env("CASHFREE_CLIENT_SECRET", "").strip())}


def cashfree_mode() -> str:
    return "production" if os.environ.get("CASHFREE_ENV", "sandbox").strip().lower() == "production" else "sandbox"


def cashfree_base() -> str:
    return "https://api.cashfree.com/pg" if cashfree_mode() == "production" else "https://sandbox.cashfree.com/pg"


def cashfree_headers() -> dict:
    return {"accept": "application/json", "content-type": "application/json", "x-api-version": "2023-08-01",
            "x-client-id": os.environ["CASHFREE_CLIENT_ID"].strip(), "x-client-secret": os.environ["CASHFREE_CLIENT_SECRET"].strip(),
            "x-request-id": str(uuid.uuid4())}


RZP = "https://api.razorpay.com/v1"
TIMEOUT = httpx.Timeout(15.0, connect=6.0)


def rzp_auth() -> tuple[str, str]:
    return os.environ["RAZORPAY_KEY_ID"].strip(), os.environ["RAZORPAY_KEY_SECRET"].strip()


def provider_error(name: str, r: httpx.Response) -> HTTPException:
    logger.warning("%s API error %s", name, r.status_code)
    if r.status_code in (401, 403):
        return HTTPException(502, f"{name} rejected the saved API keys. Please ask the site owner to update them.")
    return HTTPException(502, f"{name} could not start the payment. Please try again.")


def razorpay_signature_ok(order_id: str, payment_id: str, signature: str) -> bool:
    expected = hmac.new(rzp_auth()[1].encode(), f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature or "")


def cashfree_webhook_ok(raw: bytes, timestamp: str, signature: str) -> bool:
    secret = os.environ.get("CASHFREE_CLIENT_SECRET", "").strip()
    if not secret or not timestamp or not signature:
        return False
    expected = base64.b64encode(hmac.new(secret.encode(), timestamp.encode() + raw, hashlib.sha256).digest()).decode()
    return hmac.compare_digest(expected, signature)


class CheckoutIn(BaseModel):
    billing: Literal["monthly", "annual"]
    provider: Literal["razorpay", "cashfree"]
    origin_url: str = Field(..., max_length=300)


class RazorpayVerifyIn(BaseModel):
    razorpay_order_id: str = Field(..., max_length=100)
    razorpay_payment_id: str = Field(..., max_length=100)
    razorpay_signature: str = Field(..., max_length=200)


def public_plans(launch_count: int = 0) -> list[dict]:
    out = []
    for p in PLANS.values():
        m, mt = price_for(p, "monthly", launch_count)
        out.append({**{k: p[k] for k in ("id", "name", "audience", "org_types", "limits", "features")},
                    "prices": {"monthly_standard": p["monthly"], "monthly_launch": p["launch_monthly"], "annual": p["annual"],
                               "monthly_next": m, "monthly_next_type": mt, "annual_monthly_equivalent": round(p["annual"] / 12)},
                    "currency": CURRENCY})
    return out


def build_router(require_user, db, get_org) -> APIRouter:
    router = APIRouter(prefix="/api/billing")

    async def own_org(ctx) -> dict:
        org = await get_org(ctx["user_id"])
        if not org:
            raise HTTPException(404, "Create your business profile first")
        return org

    @router.get("/plans")
    async def plans(ctx: dict = Depends(require_user)):
        org = await get_org(ctx["user_id"])
        used = await launch_used(db, org["id"]) if org else 0
        return {"plans": public_plans(used), "launch_periods": LAUNCH_PERIODS, "launch_used": used, "providers": configured(),
                "cashfree_mode": cashfree_mode(), "period_days": PERIOD_DAYS,
                "note": "Prepaid periods: no auto-debit. Renew any time; new periods start when the current one ends."}

    @router.post("/checkout")
    async def checkout(body: CheckoutIn, request: Request, ctx: dict = Depends(require_user)):
        hosts = {request.url.hostname, (request.headers.get("x-forwarded-host") or "").split(":")[0], (request.headers.get("host") or "").split(":")[0]}
        if urlparse(body.origin_url).hostname not in hosts - {""}:  # no open redirect
            logger.info("checkout origin mismatch: %s not in %s", urlparse(body.origin_url).hostname, hosts)
            raise HTTPException(400, "Invalid origin_url")
        org = await own_org(ctx)
        if not configured()[body.provider]:
            raise HTTPException(503, f"Online payments via {body.provider.title()} are not set up yet. Please contact the VayuHealth admin to activate your plan.")
        plan = plan_for_org(org)
        amount, price_type = price_for(plan, body.billing, await launch_used(db, org["id"]))
        user = ctx["user"]
        order = {"id": f"vh_{uuid.uuid4().hex[:24]}", "org_id": org["id"], "user_id": ctx["user_id"], "provider": body.provider, "plan": plan["id"],
                 "billing": body.billing, "price_type": price_type, "amount_paise": amount, "currency": CURRENCY, "status": "created",
                 "created_at": ts(now())}
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            if body.provider == "razorpay":
                r = await client.post(f"{RZP}/orders", auth=rzp_auth(), json={
                    "amount": amount, "currency": CURRENCY, "receipt": order["id"][:40],
                    "notes": {"org_id": org["id"], "plan": plan["id"], "billing": body.billing}})
                if r.is_error:
                    raise provider_error("Razorpay", r)
                order["provider_order_id"] = r.json()["id"]
                await db.payment_orders.insert_one(dict(order))
                return {"provider": "razorpay", "order_id": order["id"], "key_id": rzp_auth()[0], "razorpay_order_id": order["provider_order_id"],
                        "amount": amount, "currency": CURRENCY, "name": "VayuHealth", "description": f"{plan['name']} · {body.billing}",
                        "prefill": {"name": user["full_name"], "email": user["email"], "contact": org.get("contact_phone", "")}}
            digits = re.sub(r"\D", "", org.get("contact_phone") or "")[-10:]
            if len(digits) != 10:
                raise HTTPException(400, "Add a 10-digit contact phone number to your business profile to pay with Cashfree")
            r = await client.post(f"{cashfree_base()}/orders", headers={**cashfree_headers(), "x-idempotency-key": order["id"]}, json={
                "order_id": order["id"], "order_amount": round(amount / 100, 2), "order_currency": CURRENCY,
                "customer_details": {"customer_id": ctx["user_id"].replace("-", "")[:50], "customer_name": user["full_name"][:100],
                                     "customer_email": user["email"], "customer_phone": digits},
                "order_note": f"{plan['name']} {body.billing}",
                "order_meta": {"return_url": f"{body.origin_url}/dashboard/business?order={order['id']}"}})
            if r.is_error:
                raise provider_error("Cashfree", r)
            data = r.json()
            order["provider_order_id"] = data.get("order_id", order["id"])
            await db.payment_orders.insert_one(dict(order))
            return {"provider": "cashfree", "order_id": order["id"], "payment_session_id": data["payment_session_id"], "mode": cashfree_mode()}

    async def confirm_with_provider(order: dict) -> None:
        if order["status"] == "paid":
            return
        try:
            async with httpx.AsyncClient(timeout=TIMEOUT) as client:
                if order["provider"] == "razorpay" and configured()["razorpay"]:
                    r = await client.get(f"{RZP}/orders/{order['provider_order_id']}", auth=rzp_auth())
                    if r.is_success and r.json().get("status") == "paid" and r.json().get("amount_paid") == order["amount_paise"]:
                        await fulfil(db, order, None)
                elif order["provider"] == "cashfree" and configured()["cashfree"]:
                    r = await client.get(f"{cashfree_base()}/orders/{order['provider_order_id']}", headers=cashfree_headers())
                    d = r.json() if r.is_success else {}
                    if d.get("order_status") == "PAID" and round(float(d.get("order_amount", 0)) * 100) == order["amount_paise"]:
                        await fulfil(db, order, d.get("cf_order_id") and str(d["cf_order_id"]))
                    elif d.get("order_status") in ("EXPIRED", "TERMINATED"):
                        await db.payment_orders.update_one({"id": order["id"], "status": "created"}, {"$set": {"status": "failed"}})
        except httpx.HTTPError as exc:
            logger.warning("payment status check failed: %s", type(exc).__name__)

    @router.post("/razorpay/verify")
    async def razorpay_verify(body: RazorpayVerifyIn, ctx: dict = Depends(require_user)):
        if not configured()["razorpay"]:
            raise HTTPException(503, "Razorpay is not set up")
        order = await db.payment_orders.find_one({"provider": "razorpay", "provider_order_id": body.razorpay_order_id, "user_id": ctx["user_id"]}, {"_id": 0})
        if not order:
            raise HTTPException(404, "Unknown order")
        if not razorpay_signature_ok(order["provider_order_id"], body.razorpay_payment_id, body.razorpay_signature):
            raise HTTPException(400, "Payment signature could not be verified")
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            r = await client.get(f"{RZP}/payments/{body.razorpay_payment_id}", auth=rzp_auth())
            p = r.json() if r.is_success else {}
            if p.get("order_id") != order["provider_order_id"] or p.get("amount") != order["amount_paise"]:
                raise HTTPException(400, "Payment does not match this order")
            if p.get("status") == "authorized":
                c = await client.post(f"{RZP}/payments/{body.razorpay_payment_id}/capture", auth=rzp_auth(), json={"amount": order["amount_paise"], "currency": CURRENCY})
                p = c.json() if c.is_success else p
        if p.get("status") != "captured":
            return {"status": "pending", "order_id": order["id"]}
        await fulfil(db, order, body.razorpay_payment_id)
        return {"status": "paid", "order_id": order["id"]}

    @router.get("/orders/{order_id}")
    async def order_status(order_id: str, ctx: dict = Depends(require_user)):
        order = await db.payment_orders.find_one({"id": order_id, "user_id": ctx["user_id"]}, {"_id": 0})
        if not order:
            raise HTTPException(404, "Order not found")
        await confirm_with_provider(order)
        order = await db.payment_orders.find_one({"id": order_id}, {"_id": 0})
        return {k: order.get(k) for k in ("id", "provider", "plan", "billing", "price_type", "amount_paise", "currency", "status", "created_at", "paid_at")}

    @router.get("/history")
    async def history(ctx: dict = Depends(require_user)):
        org = await own_org(ctx)
        subs = await db.subscriptions.find({"org_id": org["id"]}, {"_id": 0, "granted_by": 0}).sort("period_start", -1).to_list(100)
        orders = await db.payment_orders.find({"org_id": org["id"]}, {"_id": 0, "user_id": 0}).sort("created_at", -1).to_list(100)
        return {"subscriptions": subs, "orders": orders}

    @router.post("/webhooks/razorpay")
    async def razorpay_webhook(request: Request):
        raw = await request.body()
        secret = os.environ.get("RAZORPAY_WEBHOOK_SECRET", "").strip()
        sig = request.headers.get("x-razorpay-signature", "")
        if not secret or not hmac.compare_digest(hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest(), sig):
            raise HTTPException(400, "Invalid webhook signature")
        event = json.loads(raw)
        if event.get("event") == "order.paid":
            o = event["payload"]["order"]["entity"]
            p = event["payload"].get("payment", {}).get("entity", {})
            order = await db.payment_orders.find_one({"provider": "razorpay", "provider_order_id": o.get("id")}, {"_id": 0})
            if order and o.get("amount_paid") == order["amount_paise"] and o.get("currency") == CURRENCY:
                await fulfil(db, order, p.get("id"))
        elif event.get("event") == "payment.failed":
            p = event["payload"]["payment"]["entity"]
            await db.payment_orders.update_one({"provider": "razorpay", "provider_order_id": p.get("order_id"), "status": "created"}, {"$set": {"status": "failed"}})
        return {"ok": True}

    @router.post("/webhooks/cashfree")
    async def cashfree_webhook(request: Request):
        raw = await request.body()
        stamp = request.headers.get("x-webhook-timestamp", "")
        if not cashfree_webhook_ok(raw, stamp, request.headers.get("x-webhook-signature", "")):
            raise HTTPException(400, "Invalid webhook signature")
        try:
            if abs(time.time() - int(stamp) / 1000) > 900:
                raise HTTPException(400, "Stale webhook")
        except ValueError:
            raise HTTPException(400, "Invalid webhook timestamp")
        event = json.loads(raw)
        order_id = ((event.get("data") or {}).get("order") or {}).get("order_id")
        order = await db.payment_orders.find_one({"provider": "cashfree", "provider_order_id": order_id}, {"_id": 0}) if order_id else None
        if order:
            await confirm_with_provider(order)  # trust only the order status Cashfree returns to us
        return {"ok": True}

    return router
