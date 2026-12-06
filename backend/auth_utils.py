import asyncio
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import HTTPException, Response
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

COOKIE_NAME = "vayu_session"
TOKEN_TTL = timedelta(days=7)
JWT_ALG = "HS256"

MAX_FAILS = 5
LOCK_SECONDS = 15 * 60
_fails: dict[str, tuple[int, float]] = {}


def _secret() -> str:
    return os.environ["JWT_SECRET"]


async def hash_password(password: str) -> str:
    return (await asyncio.to_thread(bcrypt.hashpw, password.encode(), bcrypt.gensalt(12))).decode()


async def verify_password(password: str, hashed: str) -> bool:
    try:
        return await asyncio.to_thread(bcrypt.checkpw, password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "iat": now, "exp": now + TOKEN_TTL}, _secret(), algorithm=JWT_ALG)


def decode_token(token: str) -> str:
    try:
        return jwt.decode(token, _secret(), algorithms=[JWT_ALG])["sub"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired session")


def set_session_cookie(response: Response, user_id: str) -> None:
    response.set_cookie(COOKIE_NAME, create_token(user_id), max_age=int(TOKEN_TTL.total_seconds()),
                        httponly=True, secure=True, samesite="lax", path="/")


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="lax")


def check_lock(key: str) -> None:
    count, first = _fails.get(key, (0, 0.0))
    if count >= MAX_FAILS and time.time() - first < LOCK_SECONDS:
        raise HTTPException(status_code=429, detail="Too many failed attempts. Try again in 15 minutes.")
    if count and time.time() - first >= LOCK_SECONDS:
        _fails.pop(key, None)


def record_fail(key: str) -> None:
    count, first = _fails.get(key, (0, time.time()))
    _fails[key] = (count + 1, first)


def clear_fails(key: str) -> None:
    _fails.pop(key, None)


def _check_password_strength(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters")
    if len(v.encode()) > 72:
        raise ValueError("Password must be at most 72 bytes")
    if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
        raise ValueError("Password must contain at least one letter and one number")
    return v


class RegisterIn(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    password: str
    confirm_password: str

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Full name is required")
        return v

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return _check_password_strength(v)

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=200)


PHONE_RE = re.compile(r"^\+?[0-9 \-()]{7,20}$")
SLUG_RE = re.compile(r"^[a-z0-9-]{1,40}$")


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=80)
    phone: Optional[str] = None
    country: Optional[str] = Field(None, max_length=80)
    state: Optional[str] = Field(None, max_length=80)
    city: Optional[str] = Field(None, max_length=80)
    preferred_location: Optional[str] = None
    profile_image: Optional[str] = Field(None, max_length=500)
    age_group: Optional[str] = None
    conditions: Optional[list[str]] = None
    activity_level: Optional[str] = None

    @field_validator("full_name")
    @classmethod
    def _name(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Full name must be at least 2 characters")
        return v

    @field_validator("phone")
    @classmethod
    def _phone(cls, v):
        if v in (None, ""):
            return ""
        if not PHONE_RE.match(v):
            raise ValueError("Enter a valid phone number")
        return v

    @field_validator("preferred_location")
    @classmethod
    def _loc(cls, v):
        if v is not None and not SLUG_RE.match(v):
            raise ValueError("Invalid location")
        return v

    @field_validator("profile_image")
    @classmethod
    def _img(cls, v):
        if v and not re.match(r"^https?://", v):
            raise ValueError("Profile image must be an http(s) URL")
        return v

    @field_validator("age_group")
    @classmethod
    def _age(cls, v):
        if v is not None and v not in {"child", "adult", "senior", "pregnant"}:
            raise ValueError("Invalid age group")
        return v

    @field_validator("activity_level")
    @classmethod
    def _act(cls, v):
        if v is not None and v not in {"low", "moderate", "high"}:
            raise ValueError("Invalid activity level")
        return v

    @field_validator("conditions")
    @classmethod
    def _cond(cls, v):
        if v is not None and (len(v) > 10 or any(c not in {"asthma", "copd", "allergy", "heart"} for c in v)):
            raise ValueError("Invalid conditions")
        return v


class NotificationPrefs(BaseModel):
    aqi_threshold: int = Field(150, ge=0, le=500)
    pm25_threshold: int = Field(60, ge=0, le=500)
    channels: dict[str, bool] = Field(default_factory=lambda: {"email": True, "push": True, "sms": False, "whatsapp": False})
    daily_digest: bool = True

    @field_validator("channels")
    @classmethod
    def _ch(cls, v):
        if set(v) - {"email", "push", "sms", "whatsapp"}:
            raise ValueError("Unknown channel")
        return v


class PreferencesUpdate(BaseModel):
    temp_unit: Optional[str] = None
    aqi_unit: Optional[str] = None
    language: Optional[str] = None
    notifications: Optional[NotificationPrefs] = None

    @field_validator("temp_unit")
    @classmethod
    def _t(cls, v):
        if v is not None and v not in {"C", "F"}:
            raise ValueError("Invalid temperature unit")
        return v

    @field_validator("aqi_unit")
    @classmethod
    def _a(cls, v):
        if v is not None and v not in {"NAQI", "EPA"}:
            raise ValueError("Invalid AQI unit")
        return v

    @field_validator("language")
    @classmethod
    def _l(cls, v):
        if v is not None and not re.match(r"^[a-z]{2}(-[A-Z]{2})?$", v):
            raise ValueError("Invalid language")
        return v
