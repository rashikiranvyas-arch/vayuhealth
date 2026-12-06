from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import geo

Kind = Literal["home", "work"]


class PlaceIn(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    name: str | None = Field(None, max_length=120)


def build_router(require_user, db) -> APIRouter:
    router = APIRouter(prefix="/api/places")

    @router.get("")
    async def get_places(ctx: dict = Depends(require_user)):
        docs = await db.saved_places.find({"user_id": ctx["user_id"]}, {"_id": 0, "user_id": 0}).to_list(2)
        out = {"home": None, "work": None}
        for d in docs:
            out[d["kind"]] = d
        return out

    @router.put("/{kind}")
    async def put_place(kind: Kind, body: PlaceIn, ctx: dict = Depends(require_user)):
        name = (body.name or "").strip()
        if not name:
            try:
                name = geo.place_label(await geo.reverse_place(body.lat, body.lng))
            except HTTPException:
                name = f"{body.lat:.3f}, {body.lng:.3f}"
        doc = {"kind": kind, "name": name or f"{body.lat:.3f}, {body.lng:.3f}", "lat": round(body.lat, 4), "lng": round(body.lng, 4), "updated_at": datetime.now(timezone.utc).isoformat()}
        await db.saved_places.update_one({"user_id": ctx["user_id"], "kind": kind}, {"$set": doc, "$setOnInsert": {"user_id": ctx["user_id"]}}, upsert=True)
        return doc

    @router.delete("/{kind}")
    async def delete_place(kind: Kind, ctx: dict = Depends(require_user)):
        await db.saved_places.delete_one({"user_id": ctx["user_id"], "kind": kind})  # explicit user action, own place only
        return {"ok": True}

    return router
