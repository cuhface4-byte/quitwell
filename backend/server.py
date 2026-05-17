"""QuitWell — backend API for an addiction recovery app.

Optional JWT auth: requests can pass either Authorization: Bearer <token>
(registered user) or X-Guest-Id: <uuid> (anonymous guest). All resources are
scoped to the resolved owner id.
"""
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import asyncio
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr, ConfigDict
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta, date
import bcrypt
import jwt as pyjwt
import resend
import base64
import json as _json
from pywebpush import webpush, WebPushException
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
import httpx
from starlette.staticfiles import StaticFiles
from starlette.responses import FileResponse
from PIL import Image



ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url, tz_aware=True, tzinfo=timezone.utc)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALGO = "HS256"
RESEND_API_KEY = os.environ.get('RESEND_API_KEY', '')
SENDER_EMAIL = os.environ.get('SENDER_EMAIL', 'onboarding@resend.dev')
VAPID_SUBJECT = os.environ.get('VAPID_SUBJECT', 'mailto:hello@quitwell.app')
PAYPAL_CLIENT_ID = os.environ.get('PAYPAL_CLIENT_ID', '')
PAYPAL_CLIENT_SECRET = os.environ.get('PAYPAL_CLIENT_SECRET', '')
PAYPAL_API_BASE = 'https://api-m.sandbox.paypal.com'
if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY

# --- Admin ---
ADMIN_EMAILS = {"davidmihai928@gmail.com"}
MODERATOR_EMAILS = {"davidmihai928@gmail.com", "iannifeniser12@gmail.com"}

# --- Pro plan ---
PRO_PRICE = 8.00            # USD
PRO_DURATION_DAYS = 30
FREE_STREAK_LIMIT = 3
COACH_RATE_LIMIT = 20       # free tier: 20/hr
COACH_RATE_WINDOW_SEC = 3600

# VAPID keys cached at module level after first generation
_vapid_priv_pem: Optional[str] = None
_vapid_pub_b64url: Optional[str] = None

app = FastAPI(title="QuitWell API")
api_router = APIRouter(prefix="/api")
bearer = HTTPBearer(auto_error=False)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ============= Media / Image helpers =============
import io as _io
import re as _re
MEDIA_DIR = ROOT_DIR / 'media'
MEDIA_DIR.mkdir(exist_ok=True)


def _save_image(b64: str) -> Optional[str]:
    """Save a base64 image to media dir, return relative URL path or None."""
    if not b64:
        return None
    try:
        # Strip data-uri prefix if present
        m = _re.match(r'^data:image/\w+;base64,(.+)', b64)
        if m:
            b64 = m.group(1)
        raw = base64.b64decode(b64)
        # Size check: max 5 MB
        if len(raw) > 5 * 1024 * 1024:
            return None
        img = Image.open(_io.BytesIO(raw))
        img.verify()
        # Re-open after verify (verify consumes the file)
        img = Image.open(_io.BytesIO(raw))
        # Dimension limits
        w, h = img.size
        if w < 20 or h < 20 or w > 4000 or h > 4000:
            return None
        # Simple NSFW heuristic: check for large skin-colour regions
        if _is_likely_nsfw(img):
            return None
        ext = img.format.lower() if img.format else 'png'
        fname = f"{uuid.uuid4()}.{ext}"
        fpath = MEDIA_DIR / fname
        # Convert to RGB if palette/transparent for JPEG safety
        if ext in ('jpg', 'jpeg') and img.mode in ('P', 'RGBA'):
            img = img.convert('RGB')
        img.save(fpath, format=img.format or 'PNG')
        return f"/media/{fname}"
    except Exception:
        logging.exception("image save failed")
        return None


def _is_likely_nsfw(img) -> bool:
    """Basic heuristic: check for large uniform skin-tone regions in HSV."""
    try:
        if img.mode != 'RGB':
            img = img.convert('RGB')
        hsv = img.convert('HSV')
        pixels = list(hsv.getdata())
        total = len(pixels)
        # Common skin-tone HSV ranges
        skin = sum(
            1 for h, s, v in pixels
            if 0 <= h <= 50 and 10 <= s <= 180 and 50 <= v <= 255
        )
        ratio = skin / total
        # If > 35% of image is skin-tone AND image has few distinct colours
        if ratio > 0.35:
            # Count distinct colours (quantize for speed)
            colors = img.quantize(colors=32, method=2).getcolors()
            if colors and len(colors) < 8:
                return True
        return False
    except Exception:
        return False


# ============= Models =============
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1, max_length=60)
    guest_id: Optional[str] = None  # to migrate guest data on signup


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    is_guest: bool = False
    bonus_points: int = 0
    is_pro: bool = False
    pro_until: Optional[str] = None
    is_admin: bool = False
    is_moderator: bool = False
    penalty_applied: int = 0  # points lost in the last /auth/me call (for UI toast)
    penalty_days: int = 0
    is_banned: bool = False
    ban_reason: Optional[str] = None
    banned_at: Optional[str] = None
    warnings: int = 0
    avatar_url: Optional[str] = None


class PublicUserOut(BaseModel):
    id: str
    name: str
    avatar_url: Optional[str] = None
    is_pro: bool = False
    created_at: Optional[str] = None


class AuthOut(BaseModel):
    token: str
    user: UserOut


class AddictionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    category: str = "general"
    quit_date: str  # ISO string
    daily_cost: float = 0.0  # currency saved per day clean
    unit_per_day: float = 0.0  # e.g. cigarettes/day
    notes: str = ""


class AddictionOut(AddictionIn):
    id: str
    owner_id: str
    created_at: str


class CheckInIn(BaseModel):
    addiction_id: str
    mood: int = Field(ge=1, le=5)
    stayed_clean: bool = True
    note: str = ""


class CheckInOut(CheckInIn):
    id: str
    owner_id: str
    created_at: str


class CravingIn(BaseModel):
    addiction_id: str
    intensity: int = Field(ge=1, le=10)
    trigger: str = ""
    coped_with: str = ""
    resisted: bool = True


class CravingOut(CravingIn):
    id: str
    owner_id: str
    created_at: str


class JournalEntryIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    mood: int = Field(ge=1, le=5, default=3)


class JournalEntryOut(JournalEntryIn):
    id: str
    owner_id: str
    created_at: str


class AchievementOut(BaseModel):
    key: str
    title: str
    description: str
    icon: str
    unlocked_at: Optional[str] = None
    progress: float = 0.0  # 0-1
    progress_label: str = ""


class BugReportIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=5000)


class ReportIn(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class ChallengeIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    duration_days: int = Field(ge=3, le=90)
    addiction_id: str = ""


class ChallengeOut(ChallengeIn):
    id: str
    creator_id: str
    created_at: str
    participant_count: int = 0
    participants: list = []


class PostIn(BaseModel):
    body: str = Field(min_length=1, max_length=600)
    author_name: str = "Anonymous"
    image: Optional[str] = None  # base64-encoded image data


class PostOut(PostIn):
    id: str
    owner_id: str
    cheers: int = 0
    created_at: str
    comment_count: int = 0
    image_url: Optional[str] = None
    hidden: bool = False
    is_admin: bool = False
    is_moderator: bool = False


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=600)


class CommentOut(CommentIn):
    id: str
    post_id: str
    owner_id: str
    author_name: str
    created_at: str
    is_admin: bool = False
    is_moderator: bool = False


class FriendRequestOut(BaseModel):
    id: str
    from_user_id: str
    from_user_name: str
    to_user_id: str
    status: str  # pending / accepted / declined
    created_at: str


class MessageIn(BaseModel):
    recipient_id: str
    body: str = Field(min_length=1, max_length=2000)


class MessageOut(MessageIn):
    id: str
    sender_id: str
    created_at: str
    read: bool = False
    sender_avatar_url: Optional[str] = None


class ChatIn(BaseModel):
    addiction_id: Optional[str] = None
    message: str = Field(min_length=1, max_length=2000)
    language: Optional[str] = None


class ChatMessage(BaseModel):
    id: str
    role: str  # 'user' | 'assistant'
    content: str
    created_at: str


# ============= Auth helpers =============
def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def check_pw(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def make_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(days=30),
        "iat": datetime.now(timezone.utc),
    }
    return pyjwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def _user_is_pro(user: dict) -> bool:
    pu = user.get("pro_until")
    if not pu:
        return False
    if isinstance(pu, str):
        try:
            pu = datetime.fromisoformat(pu)
        except Exception:
            return False
    if pu.tzinfo is None:
        pu = pu.replace(tzinfo=timezone.utc)
    return pu > datetime.now(timezone.utc)


def _serialize_user(user: dict, penalty_applied: int = 0, penalty_days: int = 0) -> UserOut:
    pu = user.get("pro_until")
    if isinstance(pu, datetime):
        pu = pu.isoformat()
    return UserOut(
        id=user["id"],
        email=user["email"],
        name=user["name"],
        bonus_points=user.get("bonus_points", 0),
        is_pro=_user_is_pro(user),
        pro_until=pu,
        is_admin=user.get("email", "") in ADMIN_EMAILS,
        is_moderator=user.get("email", "") in MODERATOR_EMAILS,
        is_banned=user.get("is_banned", False),
        ban_reason=user.get("ban_reason"),
        banned_at=user.get("banned_at"),
        warnings=user.get("warnings", 0),
        avatar_url=user.get("avatar_url"),
        penalty_applied=penalty_applied,
        penalty_days=penalty_days,
    )


# --- LoL-style ranks (5 divisions each: V lowest → I highest) ---
RANKS = [
    {"key": "iron",          "label": "Iron",          "min": -10_000, "max":    99,  "div_floor":    0, "div_cap":   100, "color": "#6B7280"},
    {"key": "bronze",        "label": "Bronze",        "min":    100,  "max":   249,  "div_floor":  100, "div_cap":   250, "color": "#A07853"},
    {"key": "silver",        "label": "Silver",        "min":    250,  "max":   499,  "div_floor":  250, "div_cap":   500, "color": "#9CA3AF"},
    {"key": "gold",          "label": "Gold",          "min":    500,  "max":   999,  "div_floor":  500, "div_cap":  1000, "color": "#D4A24C"},
    {"key": "platinum",      "label": "Platinum",      "min":   1000,  "max":  1999,  "div_floor": 1000, "div_cap":  2000, "color": "#5EC8C8"},
    {"key": "diamond",       "label": "Diamond",       "min":   2000,  "max":  3999,  "div_floor": 2000, "div_cap":  4000, "color": "#7CA8F7"},
    {"key": "master",        "label": "Master",        "min":   4000,  "max":  7999,  "div_floor": 4000, "div_cap":  8000, "color": "#B57DFB"},
    {"key": "enlightenment", "label": "Enlightenment", "min":   8000,  "max": 10**9,  "div_floor": 8000, "div_cap": 50000, "color": "#EF4444"},
]
DIVISIONS = ["V", "IV", "III", "II", "I"]  # index 0 = lowest (V), 4 = highest (I)


def _division_for(rank: dict, points: int) -> str:
    floor = rank["div_floor"]
    cap = rank["div_cap"]
    span = max(1, cap - floor)
    offset = max(0, points - floor)
    idx = min(4, int(offset * 5 / span))
    return DIVISIONS[idx]


def rank_for_points(points: int) -> dict:
    for r in RANKS:
        if r["min"] <= points <= r["max"]:
            division = _division_for(r, points)
            return {
                **r,
                "division": division,
                "label_full": f"{r['label']} {division}",
            }
    r = RANKS[0]
    return {**r, "division": "V", "label_full": f"{r['label']} V"}


def rank_progress(points: int) -> dict:
    r = rank_for_points(points)
    idx = next(i for i, x in enumerate(RANKS) if x["key"] == r["key"])
    next_r = RANKS[idx + 1] if idx + 1 < len(RANKS) else None
    if not next_r:
        return {**r, "points": points, "next": None, "to_next": 0, "progress_pct": 100}
    span = next_r["min"] - max(r["min"], 0)
    earned = points - max(r["min"], 0)
    pct = max(0, min(100, int(earned * 100 / span))) if span > 0 else 100
    return {
        **r,
        "points": points,
        "next": {"key": next_r["key"], "label": next_r["label"], "color": next_r["color"], "at_points": next_r["min"]},
        "to_next": max(0, next_r["min"] - points),
        "progress_pct": pct,
    }


async def _award_points(owner: dict, delta: int, reason: str, meta: Optional[dict] = None) -> int:
    """Award (or deduct) points for a SIGNED-IN user only. Returns new total (0 for guests)."""
    if owner["is_guest"] or not owner["user"]:
        return 0
    uid = owner["user"]["id"]
    res = await db.users.find_one_and_update(
        {"id": uid},
        {"$inc": {"bonus_points": int(delta)}},
        return_document=True,
        projection={"_id": 0, "bonus_points": 1},
    )
    new_total = (res or {}).get("bonus_points", 0)
    await db.points_events.insert_one(
        {
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "delta": int(delta),
            "reason": reason,
            "meta": meta or {},
            "balance_after": new_total,
            "created_at": datetime.now(timezone.utc),
        }
    )
    return new_total


STREAK_MILESTONE_DAYS = [7, 30, 90, 365]
MISSED_CHECKIN_PENALTY = 20   # pts lost per missed day
MISSED_CHECKIN_MAX_DAYS = 7   # cap so users coming back aren't crushed


async def _apply_inactivity_penalty(user: dict) -> tuple[int, int]:
    """Deduct points for missed daily check-ins. Returns (points_lost, days_missed)."""
    uid = user["id"]
    addictions_count = await db.addictions.count_documents({"owner_id": uid})
    if addictions_count == 0:
        return 0, 0
    today = datetime.now(timezone.utc).date()
    last_eval_str = user.get("last_penalty_eval_date")
    if not last_eval_str:
        await db.users.update_one(
            {"id": uid}, {"$set": {"last_penalty_eval_date": today.isoformat()}}
        )
        return 0, 0
    try:
        last_eval = date.fromisoformat(last_eval_str)
    except Exception:
        await db.users.update_one(
            {"id": uid}, {"$set": {"last_penalty_eval_date": today.isoformat()}}
        )
        return 0, 0
    if today <= last_eval:
        return 0, 0
    # iterate days between last_eval (exclusive) and today (exclusive) — today is grace
    penalty_days = 0
    d = last_eval
    while d < today - timedelta(days=1):
        d = d + timedelta(days=1)
        prefix = d.isoformat()
        had = await db.checkins.count_documents(
            {"owner_id": uid, "created_at": {"$regex": f"^{prefix}"}}
        )
        if had == 0:
            penalty_days += 1
        if penalty_days >= MISSED_CHECKIN_MAX_DAYS:
            break
    if penalty_days > 0:
        delta = -MISSED_CHECKIN_PENALTY * penalty_days
        await db.users.find_one_and_update(
            {"id": uid}, {"$inc": {"bonus_points": delta}}
        )
        await db.points_events.insert_one({
            "id": str(uuid.uuid4()),
            "user_id": uid,
            "delta": delta,
            "reason": "missed_checkin_penalty",
            "meta": {"days": penalty_days},
            "created_at": datetime.now(timezone.utc),
        })
    await db.users.update_one(
        {"id": uid}, {"$set": {"last_penalty_eval_date": today.isoformat()}}
    )
    return (MISSED_CHECKIN_PENALTY * penalty_days), penalty_days


async def _check_streak_milestones(owner: dict, addiction: dict) -> list[int]:
    """If clean-days crosses a milestone for this addiction, award +100 once.
    Only awards milestones crossed since the last check-in to prevent backfilling.
    Returns list of milestones JUST awarded (for client UI)."""
    if owner["is_guest"] or not owner["user"] or not addiction:
        return []
    try:
        quit_dt = datetime.fromisoformat(addiction["quit_date"])
    except Exception:
        return []
    if quit_dt.tzinfo is None:
        quit_dt = quit_dt.replace(tzinfo=timezone.utc)

    now_utc = datetime.now(timezone.utc)
    days_clean = (now_utc - quit_dt).days

    # Determine streak length at last check-in to avoid backfilling
    last_checkin = await db.checkins.find_one(
        {"addiction_id": addiction["id"], "owner_id": owner["id"], "stayed_clean": True},
        sort=[("created_at", -1)],
        projection={"_id": 0, "created_at": 1},
    )
    last_streak = 0
    if last_checkin and last_checkin.get("created_at"):
        try:
            last_ci_dt = datetime.fromisoformat(last_checkin["created_at"])
            last_streak = max(0, (last_ci_dt - quit_dt).days)
        except Exception:
            last_streak = 0

    awarded: list[int] = []
    for threshold in STREAK_MILESTONE_DAYS:
        if days_clean < threshold:
            continue
        # Only award milestones crossed since the last check-in
        if threshold <= last_streak:
            continue
        r = await db.streak_milestones.update_one(
            {
                "user_id": owner["user"]["id"],
                "addiction_id": addiction["id"],
                "days": threshold,
            },
            {
                "$setOnInsert": {
                    "id": str(uuid.uuid4()),
                    "user_id": owner["user"]["id"],
                    "addiction_id": addiction["id"],
                    "days": threshold,
                    "awarded_at": now_iso(),
                }
            },
            upsert=True,
        )
        if r.upserted_id:
            await _award_points(
                owner, 100, f"streak_milestone_{threshold}d",
                {"days": threshold, "addiction_id": addiction["id"], "addiction_name": addiction.get("name", "")},
            )
            awarded.append(threshold)
    return awarded



async def get_owner(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
    x_guest_id: Optional[str] = Header(default=None),
) -> dict:
    """Resolve owner from JWT first, fall back to guest id header."""
    if creds and creds.credentials:
        try:
            payload = pyjwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGO])
            uid = payload.get("sub")
            user = await db.users.find_one({"id": uid}, {"_id": 0})
            if user:
                return {"id": user["id"], "is_guest": False, "user": user}
        except Exception:
            pass
    if x_guest_id:
        return {"id": f"guest:{x_guest_id}", "is_guest": True, "user": None}
    raise HTTPException(401, "Missing auth — provide Authorization or X-Guest-Id header")


async def require_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
) -> dict:
    if not creds or not creds.credentials:
        raise HTTPException(401, "Login required")
    try:
        payload = pyjwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGO])
    except Exception:
        raise HTTPException(401, "Invalid token")
    user = await db.users.find_one({"id": payload.get("sub")}, {"_id": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user


# ============= Routes =============
@api_router.get("/")
async def root():
    return {"app": "QuitWell", "status": "ok"}


# --- Auth ---
@api_router.post("/auth/register", response_model=AuthOut)
async def register(payload: RegisterIn):
    existing = await db.users.find_one({"email": payload.email.lower()}, {"_id": 0})
    if existing:
        raise HTTPException(400, "Email already registered")
    user_id = str(uuid.uuid4())
    user_doc = {
        "id": user_id,
        "email": payload.email.lower(),
        "name": payload.name,
        "password_hash": hash_pw(payload.password),
        "bonus_points": 50,  # signup bonus
        "created_at": now_iso(),
    }
    await db.users.insert_one(dict(user_doc))

    # migrate guest data
    if payload.guest_id:
        guest_owner = f"guest:{payload.guest_id}"
        await db.addictions.update_many({"owner_id": guest_owner}, {"$set": {"owner_id": user_id}})
        await db.checkins.update_many({"owner_id": guest_owner}, {"$set": {"owner_id": user_id}})
        await db.cravings.update_many({"owner_id": guest_owner}, {"$set": {"owner_id": user_id}})
        await db.posts.update_many({"owner_id": guest_owner}, {"$set": {"owner_id": user_id}})

    token = make_token(user_id)
    return AuthOut(
        token=token,
        user=_serialize_user(user_doc),
    )


@api_router.post("/auth/login", response_model=AuthOut)
async def login(payload: LoginIn):
    user = await db.users.find_one({"email": payload.email.lower()}, {"_id": 0})
    if not user or not check_pw(payload.password, user["password_hash"]):
        raise HTTPException(401, "Invalid email or password")
    token = make_token(user["id"])
    return AuthOut(token=token, user=_serialize_user(user))


@api_router.get("/auth/me", response_model=UserOut)
async def me(user=Depends(require_user)):
    lost, days = await _apply_inactivity_penalty(user)
    if lost:
        fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0})
        if fresh:
            user = fresh
    return _serialize_user(user, penalty_applied=lost, penalty_days=days)


class ProfileUpdateIn(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    avatar_url: Optional[str] = None


@api_router.put("/me", response_model=UserOut)
async def update_me(payload: ProfileUpdateIn, user=Depends(require_user)):
    update = {}
    if payload.name is not None:
        update["name"] = payload.name
    if payload.avatar_url is not None:
        update["avatar_url"] = payload.avatar_url
    if update:
        await db.users.update_one({"id": user["id"]}, {"$set": update})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return _serialize_user(fresh) if fresh else _serialize_user(user)


class AvatarUploadIn(BaseModel):
    image: str


@api_router.post("/me/avatar")
async def upload_avatar(payload: AvatarUploadIn, user=Depends(require_user)):
    url = _save_image(payload.image)
    if not url:
        raise HTTPException(400, "Image rejected — try a different image")
    await db.users.update_one({"id": user["id"]}, {"$set": {"avatar_url": url}})
    return {"avatar_url": url}


# --- User Settings (audio, privacy) ---
class UserSettingsIn(BaseModel):
    display_name_private: bool = False
    sfx_enabled: bool = True
    music_enabled: bool = False
    sfx_volume: float = Field(ge=0.0, le=1.0, default=0.7)
    music_volume: float = Field(ge=0.0, le=1.0, default=0.4)
    master_volume: float = Field(ge=0.0, le=1.0, default=0.7)
    music_track: str = "lofi"


@api_router.get("/me/settings")
async def get_user_settings(user=Depends(require_user)):
    doc = await db.user_settings.find_one({"user_id": user["id"]}, {"_id": 0})
    if not doc:
        return UserSettingsIn().model_dump()
    return {k: doc.get(k, v) for k, v in UserSettingsIn().model_dump().items()}


@api_router.put("/me/settings")
async def set_user_settings(payload: UserSettingsIn, user=Depends(require_user)):
    await db.user_settings.update_one(
        {"user_id": user["id"]},
        {"$set": {**payload.model_dump(), "user_id": user["id"], "updated_at": now_iso()}},
        upsert=True,
    )
    return {"ok": True, **payload.model_dump()}


# --- Account management ---
class ChangePasswordIn(BaseModel):
    old_password: str
    new_password: str = Field(min_length=6)


@api_router.post("/auth/change-password")
async def change_password(payload: ChangePasswordIn, user=Depends(require_user)):
    if not check_pw(payload.old_password, user["password_hash"]):
        raise HTTPException(400, "Current password is wrong")
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"password_hash": hash_pw(payload.new_password)}},
    )
    return {"ok": True}


@api_router.get("/me/export")
async def export_my_data(user=Depends(require_user)):
    uid = user["id"]
    addictions = await db.addictions.find({"owner_id": uid}, {"_id": 0}).to_list(500)
    checkins = await db.checkins.find({"owner_id": uid}, {"_id": 0}).to_list(5000)
    cravings = await db.cravings.find({"owner_id": uid}, {"_id": 0}).to_list(5000)
    steps = await db.steps.find({"owner_id": uid}, {"_id": 0}).to_list(5000)
    points = await db.points_events.find({"user_id": uid}, {"_id": 0}).to_list(5000)
    for arr in (points,):
        for r in arr:
            if isinstance(r.get("created_at"), datetime):
                r["created_at"] = r["created_at"].isoformat()
    return {
        "exported_at": now_iso(),
        "user": {
            "id": uid,
            "email": user["email"],
            "name": user["name"],
            "bonus_points": user.get("bonus_points", 0),
            "created_at": user.get("created_at"),
        },
        "addictions": addictions,
        "checkins": checkins,
        "cravings": cravings,
        "steps": steps,
        "points_events": points,
    }


class DeleteAccountIn(BaseModel):
    password: str


@api_router.post("/auth/delete-account")
async def delete_account(payload: DeleteAccountIn, user=Depends(require_user)):
    if not check_pw(payload.password, user["password_hash"]):
        raise HTTPException(400, "Password is wrong")
    uid = user["id"]
    await db.addictions.delete_many({"owner_id": uid})
    await db.checkins.delete_many({"owner_id": uid})
    await db.cravings.delete_many({"owner_id": uid})
    await db.steps.delete_many({"owner_id": uid})
    await db.posts.delete_many({"owner_id": uid})
    await db.cheers.delete_many({"owner_id": uid})
    await db.coach_messages.delete_many({"owner_id": uid})
    await db.coach_hits.delete_many({"owner_id": uid})
    await db.push_subs.delete_many({"owner_id": uid})
    await db.points_events.delete_many({"user_id": uid})
    await db.streak_milestones.delete_many({"user_id": uid})
    await db.user_settings.delete_many({"user_id": uid})
    await db.reminder_prefs.delete_many({"user_id": uid})
    await db.users.delete_one({"id": uid})
    return {"ok": True}


# --- Addictions ---
@api_router.post("/addictions", response_model=AddictionOut)
async def create_addiction(payload: AddictionIn, owner=Depends(get_owner)):
    # Free-tier gate: max FREE_STREAK_LIMIT streaks unless Pro
    pro = (not owner["is_guest"]) and _user_is_pro(owner["user"])
    if not pro:
        count = await db.addictions.count_documents({"owner_id": owner["id"]})
        if count >= FREE_STREAK_LIMIT:
            raise HTTPException(
                402,
                f"Free tier supports up to {FREE_STREAK_LIMIT} streaks. Upgrade to Pro for unlimited.",
            )
    doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "created_at": now_iso(),
        **payload.model_dump(),
    }
    await db.addictions.insert_one(dict(doc))
    return AddictionOut(**doc)


@api_router.get("/addictions", response_model=List[AddictionOut])
async def list_addictions(owner=Depends(get_owner)):
    rows = await db.addictions.find({"owner_id": owner["id"]}, {"_id": 0}).to_list(200)
    return [AddictionOut(**r) for r in rows]


@api_router.delete("/addictions/{aid}")
async def delete_addiction(aid: str, owner=Depends(get_owner)):
    r = await db.addictions.delete_one({"id": aid, "owner_id": owner["id"]})
    if r.deleted_count == 0:
        raise HTTPException(404, "Not found")
    await db.checkins.delete_many({"addiction_id": aid, "owner_id": owner["id"]})
    await db.cravings.delete_many({"addiction_id": aid, "owner_id": owner["id"]})
    return {"ok": True}


@api_router.put("/addictions/{aid}")
async def update_addiction(aid: str, payload: AddictionIn, owner=Depends(get_owner)):
    """Edit an existing addiction."""
    r = await db.addictions.update_one(
        {"id": aid, "owner_id": owner["id"]},
        {"$set": {
            "name": payload.name,
            "category": payload.category,
            "quit_date": payload.quit_date,
            "daily_cost": payload.daily_cost,
            "unit_per_day": payload.unit_per_day,
            "notes": payload.notes,
        }},
    )
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")
    updated = await db.addictions.find_one({"id": aid, "owner_id": owner["id"]}, {"_id": 0})
    return AddictionOut(**updated)


@api_router.post("/addictions/{aid}/reset")
async def reset_streak(aid: str, owner=Depends(get_owner)):
    """User relapsed — reset quit date to now."""
    r = await db.addictions.update_one(
        {"id": aid, "owner_id": owner["id"]},
        {"$set": {"quit_date": now_iso()}},
    )
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


# --- Check-ins ---
@api_router.post("/checkins", response_model=CheckInOut)
async def create_checkin(payload: CheckInIn, owner=Depends(get_owner)):
    # 24-hour cooldown per addiction
    recent = await db.checkins.find_one(
        {"addiction_id": payload.addiction_id, "owner_id": owner["id"]},
        sort=[("created_at", -1)],
        projection={"_id": 0, "created_at": 1},
    )
    if recent and recent.get("created_at"):
        try:
            last_dt = datetime.fromisoformat(recent["created_at"])
            if (datetime.now(timezone.utc) - last_dt).total_seconds() < 86400:
                raise HTTPException(429, "Daily check-in already done. Come back in 24h.")
        except HTTPException:
            raise
        except Exception:
            pass

    doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "created_at": now_iso(),
        **payload.model_dump(),
    }
    await db.checkins.insert_one(dict(doc))
    # Points: +10 stayed clean, -15 slipped (signed-in only)
    delta = 10 if payload.stayed_clean else -15
    await _award_points(
        owner, delta,
        "checkin_clean" if payload.stayed_clean else "checkin_slip",
        {"addiction_id": payload.addiction_id},
    )
    # Streak milestone bonuses
    if payload.stayed_clean:
        addiction = await db.addictions.find_one(
            {"id": payload.addiction_id, "owner_id": owner["id"]}, {"_id": 0}
        )
        if addiction:
            await _check_streak_milestones(owner, addiction)
    return CheckInOut(**doc)


@api_router.get("/checkins", response_model=List[CheckInOut])
async def list_checkins(addiction_id: Optional[str] = None, owner=Depends(get_owner)):
    q: dict = {"owner_id": owner["id"]}
    if addiction_id:
        q["addiction_id"] = addiction_id
    rows = await db.checkins.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [CheckInOut(**r) for r in rows]


# --- Cravings ---
@api_router.post("/cravings", response_model=CravingOut)
async def create_craving(payload: CravingIn, owner=Depends(get_owner)):
    doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "created_at": now_iso(),
        **payload.model_dump(),
    }
    await db.cravings.insert_one(dict(doc))
    delta = 5 if payload.resisted else -10
    await _award_points(
        owner, delta,
        "craving_resisted" if payload.resisted else "craving_caved",
        {"addiction_id": payload.addiction_id, "intensity": payload.intensity},
    )
    return CravingOut(**doc)


@api_router.get("/cravings", response_model=List[CravingOut])
async def list_cravings(addiction_id: Optional[str] = None, owner=Depends(get_owner)):
    q: dict = {"owner_id": owner["id"]}
    if addiction_id:
        q["addiction_id"] = addiction_id
    rows = await db.cravings.find(q, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [CravingOut(**r) for r in rows]


# --- Community feed ---

def _enrich_post(p: dict) -> dict:
    """Add comment_count and strip image base64 from response, use image_url instead."""
    p["comment_count"] = 0
    p["image_url"] = p.pop("image", None)
    return p


async def _check_not_banned(owner: dict):
    user = owner.get("user")
    if user and user.get("is_banned"):
        raise HTTPException(403, f"Account suspended: {user.get('ban_reason', 'No reason provided')}")

@api_router.post("/community/posts", response_model=PostOut)
async def create_post(payload: PostIn, owner=Depends(get_owner)):
    await _check_not_banned(owner)
    image_url = None
    if payload.image:
        image_url = _save_image(payload.image)
        if not image_url:
            raise HTTPException(400, "Image rejected — try a different image")
    email = owner.get("user", {}).get("email", "") if owner.get("user") else ""
    doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "cheers": 0,
        "created_at": now_iso(),
        "body": payload.body,
        "author_name": payload.author_name,
        "image": image_url,
        "is_admin": email in ADMIN_EMAILS,
        "is_moderator": email in MODERATOR_EMAILS,
    }
    try:
        await db.posts.insert_one(dict(doc))
    except Exception as e:
        logging.exception("MongoDB insert_one failed")
        raise HTTPException(500, f"Database error: {e}")
    try:
        out = PostOut(**{**doc, "comment_count": 0, "image_url": image_url})
    except Exception as e:
        logging.exception("PostOut construction failed")
        raise HTTPException(500, f"Response error: {e}")
    return out


@api_router.get("/community/posts", response_model=List[PostOut])
async def list_posts():
    try:
        rows = await db.posts.find({"hidden": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(100)
    except Exception as e:
        logging.exception("MongoDB find failed")
        raise HTTPException(500, f"Database error: {e}")
    out = []
    for r in rows:
        try:
            cc = await db.comments.count_documents({"post_id": r["id"]})
            image_url = r.pop("image", None)
            out.append(PostOut(**{**r, "comment_count": cc, "image_url": image_url}))
        except Exception:
            logging.exception("Skipping bad post %s", r.get("id", "?"))
    return out


# --- Comments on posts ---

@api_router.post("/community/posts/{pid}/comments", response_model=CommentOut)
async def create_comment(pid: str, payload: CommentIn, owner=Depends(get_owner)):
    await _check_not_banned(owner)
    post = await db.posts.find_one({"id": pid}, {"_id": 0})
    if not post:
        raise HTTPException(404, "Post not found")
    author_name = "Anonymous"
    email = ""
    if not owner.get("is_guest") and owner.get("user"):
        u = owner["user"]
        author_name = u.get("name", "Anonymous")
        email = u.get("email", "")
    doc = {
        "id": str(uuid.uuid4()),
        "post_id": pid,
        "owner_id": owner["id"],
        "author_name": author_name,
        "body": payload.body,
        "created_at": now_iso(),
        "is_admin": email in ADMIN_EMAILS,
        "is_moderator": email in MODERATOR_EMAILS,
    }
    await db.comments.insert_one(dict(doc))
    return CommentOut(**doc)


@api_router.get("/community/posts/{pid}/comments", response_model=List[CommentOut])
async def list_comments(pid: str):
    rows = await db.comments.find({"post_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(100)
    return [CommentOut(**r) for r in rows]


# --- Cheers ---

@api_router.post("/community/posts/{pid}/cheer")
async def cheer_post(pid: str, owner=Depends(get_owner)):
    await _check_not_banned(owner)
    existing = await db.cheers.find_one(
        {"post_id": pid, "owner_id": owner["id"]}, {"_id": 0}
    )
    if existing:
        post = await db.posts.find_one({"id": pid}, {"_id": 0})
        if not post:
            raise HTTPException(404, "Not found")
        return {"ok": True, "cheers": post["cheers"], "already_cheered": True}
    try:
        await db.cheers.insert_one(
            {"id": str(uuid.uuid4()), "post_id": pid, "owner_id": owner["id"], "created_at": now_iso()}
        )
    except Exception:
        post = await db.posts.find_one({"id": pid}, {"_id": 0})
        if not post:
            raise HTTPException(404, "Not found")
        return {"ok": True, "cheers": post["cheers"], "already_cheered": True}
    r = await db.posts.update_one({"id": pid}, {"$inc": {"cheers": 1}})
    if r.matched_count == 0:
        await db.cheers.delete_one({"post_id": pid, "owner_id": owner["id"]})
        raise HTTPException(404, "Not found")
    post = await db.posts.find_one({"id": pid}, {"_id": 0})
    return {"ok": True, "cheers": post["cheers"], "already_cheered": False}


@api_router.get("/community/cheered")
async def my_cheers(owner=Depends(get_owner)):
    rows = await db.cheers.find({"owner_id": owner["id"]}, {"_id": 0, "post_id": 1}).to_list(500)
    return {"post_ids": [r["post_id"] for r in rows]}


# --- Admin ---

def _is_admin(owner: dict) -> bool:
    user = owner.get("user")
    if not user:
        return False
    return user.get("email", "") in ADMIN_EMAILS

def _is_staff(owner: dict) -> bool:
    user = owner.get("user")
    if not user:
        return False
    return user.get("email", "") in ADMIN_EMAILS or user.get("email", "") in MODERATOR_EMAILS


@api_router.delete("/community/posts/{pid}")
async def admin_delete_post(pid: str, owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    result = await db.posts.delete_one({"id": pid})
    if result.deleted_count == 0:
        raise HTTPException(404, "Post not found")
    # Clean up related data
    await db.comments.delete_many({"post_id": pid})
    await db.cheers.delete_many({"post_id": pid})
    return {"ok": True}


# --- Friends ---

@api_router.get("/friends")
async def list_friends(owner=Depends(get_owner)):
    rows = await db.friends.find(
        {"$or": [{"user_id": owner["id"]}, {"friend_id": owner["id"]}]},
        {"_id": 0},
    ).to_list(500)
    out = []
    for r in rows:
        fid = r["friend_id"] if r["user_id"] == owner["id"] else r["user_id"]
        fu = await db.users.find_one({"id": fid}, {"_id": 0, "name": 1, "avatar_url": 1})
        if fu:
            out.append({"id": fid, "name": fu.get("name", "Unknown"), "avatar_url": fu.get("avatar_url")})
    return out


@api_router.post("/friends/request/{uid}")
async def send_friend_request(uid: str, owner=Depends(get_owner)):
    target = await db.users.find_one({"id": uid}, {"_id": 0})
    if not target:
        target = await db.users.find_one({"email": uid}, {"_id": 0})
    if not target:
        raise HTTPException(404, "User not found — check the email")
    target_id = target["id"]
    if owner["id"] == target_id:
        raise HTTPException(400, "Cannot friend yourself")
    existing = await db.friend_requests.find_one(
        {"$or": [
            {"from_user_id": owner["id"], "to_user_id": target_id},
            {"from_user_id": target_id, "to_user_id": owner["id"]},
        ]},
        {"_id": 0},
    )
    if existing:
        raise HTTPException(400, "Request already exists")
    doc = {
        "id": str(uuid.uuid4()),
        "from_user_id": owner["id"],
        "to_user_id": target_id,
        "status": "pending",
        "created_at": now_iso(),
    }
    await db.friend_requests.insert_one(dict(doc))
    return {"ok": True}


@api_router.get("/friends/requests")
async def list_friend_requests(owner=Depends(get_owner)):
    rows = await db.friend_requests.find(
        {"to_user_id": owner["id"], "status": "pending"},
        {"_id": 0},
    ).sort("created_at", -1).to_list(100)
    out = []
    for r in rows:
        fu = await db.users.find_one({"id": r["from_user_id"]}, {"_id": 0, "name": 1})
        out.append({
            "id": r["id"],
            "from_user_id": r["from_user_id"],
            "from_user_name": fu.get("name", "Unknown") if fu else "Unknown",
            "status": r["status"],
            "created_at": r["created_at"],
        })
    return out


@api_router.post("/friends/accept/{uid}")
async def accept_friend_request(uid: str, owner=Depends(get_owner)):
    req = await db.friend_requests.find_one(
        {"from_user_id": uid, "to_user_id": owner["id"], "status": "pending"},
        {"_id": 0},
    )
    if not req:
        raise HTTPException(404, "No pending request from this user")
    await db.friend_requests.update_one(
        {"id": req["id"]}, {"$set": {"status": "accepted"}},
    )
    # Create bidirectional friendship
    await db.friends.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": owner["id"],
        "friend_id": uid,
        "created_at": now_iso(),
    })
    return {"ok": True}


@api_router.post("/friends/decline/{uid}")
async def decline_friend_request(uid: str, owner=Depends(get_owner)):
    await db.friend_requests.update_one(
        {"from_user_id": uid, "to_user_id": owner["id"], "status": "pending"},
        {"$set": {"status": "declined"}},
    )
    return {"ok": True}


@api_router.delete("/friends/{uid}")
async def remove_friend(uid: str, owner=Depends(get_owner)):
    await db.friends.delete_many({
        "$or": [
            {"user_id": owner["id"], "friend_id": uid},
            {"user_id": uid, "friend_id": owner["id"]},
        ]
    })
    return {"ok": True}


@api_router.get("/users/{user_id}", response_model=PublicUserOut)
async def get_public_profile(user_id: str):
    user = await db.users.find_one({"id": user_id}, {"_id": 0, "id": 1, "name": 1, "avatar_url": 1, "pro_until": 1, "created_at": 1})
    if not user:
        raise HTTPException(404, "User not found")
    pu = user.get("pro_until")
    if isinstance(pu, datetime):
        pu = pu.isoformat()
    return PublicUserOut(
        id=user["id"],
        name=user["name"],
        avatar_url=user.get("avatar_url"),
        is_pro=_user_is_pro(user),
        created_at=user.get("created_at"),
    )


# --- Direct Messages ---

@api_router.post("/dm/send", response_model=MessageOut)
async def send_dm(payload: MessageIn, owner=Depends(get_owner)):
    await _check_not_banned(owner)
    # Must be friends
    friend = await db.friends.find_one({
        "$or": [
            {"user_id": owner["id"], "friend_id": payload.recipient_id},
            {"user_id": payload.recipient_id, "friend_id": owner["id"]},
        ]
    })
    if not friend:
        raise HTTPException(403, "You can only message friends")
    doc = {
        "id": str(uuid.uuid4()),
        "sender_id": owner["id"],
        "recipient_id": payload.recipient_id,
        "body": payload.body,
        "created_at": now_iso(),
        "read": False,
    }
    await db.messages.insert_one(dict(doc))
    u = await db.users.find_one({"id": owner["id"]}, {"_id": 0, "avatar_url": 1})
    doc["sender_avatar_url"] = (u or {}).get("avatar_url")
    return MessageOut(**doc)


@api_router.get("/dm/conversations")
async def list_conversations(owner=Depends(get_owner)):
    """Return list of users you've exchanged messages with, with last message preview."""
    rows = await db.messages.find(
        {"$or": [{"sender_id": owner["id"]}, {"recipient_id": owner["id"]}]},
        {"_id": 0},
    ).sort("created_at", -1).to_list(500)
    seen = {}
    for m in rows:
        other_id = m["recipient_id"] if m["sender_id"] == owner["id"] else m["sender_id"]
        if other_id not in seen:
            fu = await db.users.find_one({"id": other_id}, {"_id": 0, "name": 1, "avatar_url": 1})
            seen[other_id] = {
                "user_id": other_id,
                "name": fu.get("name", "Unknown") if fu else "Unknown",
                "avatar_url": fu.get("avatar_url") if fu else None,
                "last_message": m["body"][:100],
                "last_message_at": m["created_at"],
                "unread": 1 if (m["recipient_id"] == owner["id"] and not m["read"]) else 0,
            }
        elif m["recipient_id"] == owner["id"] and not m["read"]:
            seen[other_id]["unread"] += 1
    return list(seen.values())


@api_router.get("/dm/messages/{uid}")
async def get_dm_thread(uid: str, since: Optional[str] = None, owner=Depends(get_owner)):
    # Mark incoming as read
    await db.messages.update_many(
        {"sender_id": uid, "recipient_id": owner["id"], "read": False},
        {"$set": {"read": True}},
    )
    q = {"$or": [
        {"sender_id": owner["id"], "recipient_id": uid},
        {"sender_id": uid, "recipient_id": owner["id"]},
    ]}
    if since:
        q["created_at"] = {"$gt": since}
    rows = await db.messages.find(q, {"_id": 0}).sort("created_at", 1).to_list(500)
    # Attach sender avatar
    avatar_cache = {}
    async def _avatar(sid):
        if sid not in avatar_cache:
            u = await db.users.find_one({"id": sid}, {"_id": 0, "avatar_url": 1})
            avatar_cache[sid] = (u or {}).get("avatar_url")
        return avatar_cache[sid]
    out = []
    for r in rows:
        r["sender_avatar_url"] = await _avatar(r["sender_id"])
        out.append(MessageOut(**r))
    return out


@api_router.get("/dm/unread")
async def dm_unread_count(owner=Depends(get_owner)):
    count = await db.messages.count_documents({"recipient_id": owner["id"], "read": False})
    return {"unread": min(count, 99)}


# --- AI Coach (Ollama / local LLM) ---

def _detect_language(text: str) -> str:
    scores = {"en": 0, "fr": 0, "es": 0, "de": 0, "pt": 0}
    lower = text.lower()
    words = lower.split()

    for w in words:
        wc = w.strip(".,!?;:")
        if wc in (
            "je", "tu", "il", "elle", "nous", "vous", "ils", "elles", "le", "la", "les", "un", "une", "des",
            "et", "ou", "mais", "donc", "car", "ni", "ce", "cet", "cette", "ces", "mon", "ton", "son", "mes",
            "tes", "ses", "nos", "vos", "leurs", "au", "aux", "du", "des", "sur", "dans", "avec", "pour",
            "pas", "plus", "tout", "très", "suis", "es", "est", "sommes", "êtes", "sont", "ai", "as", "a",
            "avons", "avez", "ont", "fait", "faire", "peut", "veux", "veut", "vouloir", "sais", "sait",
            "savoir", "parle", "parles", "parlons", "parlez", "parlent", "merci", "bonjour", "salut",
            "comment", "pourquoi", "quand", "où", "qui", "que", "quoi", "j'ai", "c'est", "ceci", "cela",
            "celui", "celle", "ceux", "celles", "rien", "quelque", "chaque", "aussi", "alors", "enfin",
            "aujourd'hui", "demain", "hier", "soir", "matin", "après-midi", "ami", "amie", "gens", "personne",
            "temps", "chose", "monde", "jour", "nuit", "aide", "besoin", "envie", "peur", "sens", "trop",
            "déjà", "encore", "toujours", "jamais", "souvent", "parfois", "maintenant", "d'abord", "après",
            "avant", "depuis", "pendant", "jusqu'", "entre", "sans", "chez", "voici", "voilà",
        ):
            scores["fr"] += 1
        if wc in (
            "el", "la", "los", "las", "un", "una", "unos", "unas", "yo", "tú", "él", "ella", "usted",
            "nosotros", "nosotras", "vosotros", "vosotras", "ellos", "ellas", "ustedes", "mi", "tu", "su",
            "mis", "tus", "sus", "nuestro", "nuestra", "nuestros", "nuestras", "vuestro", "vuestra",
            "vuestros", "vuestras", "y", "e", "o", "u", "pero", "sino", "porque", "si", "no", "que", "de",
            "en", "a", "con", "por", "para", "es", "son", "está", "están", "estoy", "estás", "estamos",
            "estáis", "soy", "eres", "somos", "sois", "he", "has", "ha", "hemos", "habéis", "han", "tengo",
            "tienes", "tiene", "tenemos", "tenéis", "tienen", "hago", "haces", "hace", "hacemos", "hacéis",
            "hacen", "puedo", "puedes", "puede", "podemos", "podéis", "pueden", "quiero", "quieres", "quiere",
            "queremos", "queréis", "quieren", "sé", "sabes", "sabe", "sabemos", "sabéis", "saben", "digo",
            "dices", "dice", "decimos", "decís", "dicen", "voy", "vas", "va", "vamos", "vais", "van",
            "bien", "mal", "más", "menos", "mucho", "poco", "todo", "nada", "algo", "siempre", "nunca",
            "también", "ya", "ahora", "hoy", "mañana", "ayer", "gracias", "hola", "adiós", "bueno", "malo",
            "grande", "pequeño", "buenos", "buenas", "días", "noches", "tardes", "señor", "señora", "amigo",
            "gente", "persona", "cosa", "tiempo", "día", "noche", "mundo", "vida", "ayuda", "necesito",
            "quiero", "tengo", "siento", "creo", "pienso", "gusta", "duele", "pasa", "pasar",
        ):
            scores["es"] += 1
        if wc in (
            "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "eines",
            "ich", "du", "er", "sie", "es", "wir", "ihr", "sie", "mir", "dir", "ihm", "ihr", "uns", "euch",
            "ihnen", "mein", "dein", "sein", "ihr", "unser", "euer", "ihr", "meine", "deine", "seine",
            "ihre", "unsere", "eure", "ihre", "und", "oder", "aber", "denn", "weil", "dass", "wenn",
            "als", "wie", "nicht", "ja", "nein", "doch", "schon", "noch", "auch", "nur", "sehr", "so",
            "ganz", "gar", "bereits", "immer", "nie", "oft", "manchmal", "jetzt", "heute", "morgen",
            "gestern", "danke", "hallo", "tschüss", "gut", "schlecht", "groß", "klein", "viel", "wenig",
            "alles", "nichts", "etwas", "bin", "bist", "ist", "sind", "seid", "habe", "hast", "hat", "haben",
            "habt", "kann", "kannst", "können", "könnt", "mag", "magst", "mögen", "mögt", "will", "willst",
            "wollen", "wollt", "weiß", "weißt", "wissen", "wisst", "tue", "tust", "tut", "tun", "tut",
            "gehe", "gehst", "geht", "gehen", "geht", "mache", "machst", "macht", "machen", "macht",
            "sage", "sagst", "sagt", "sagen", "sagt", "leid", "hilfe", "brauche", "fühle", "denke",
        ):
            scores["de"] += 1
        if wc in (
            "o", "a", "os", "as", "um", "uma", "uns", "umas", "eu", "tu", "ele", "ela", "nós", "vós",
            "eles", "elas", "você", "vocês", "meu", "meus", "minha", "minhas", "teu", "teus", "tua", "tuas",
            "seu", "seus", "sua", "suas", "nosso", "nossa", "nossos", "nossas", "vosso", "vossa", "vossos",
            "vossas", "e", "ou", "mas", "porque", "pois", "que", "se", "não", "sim", "muito", "pouco",
            "todo", "toda", "todos", "todas", "nada", "algo", "sempre", "nunca", "também", "já", "ainda",
            "agora", "hoje", "amanhã", "ontem", "bem", "mal", "mais", "menos", "obrigado", "obrigada",
            "olá", "tchau", "bom", "boa", "bons", "boas", "ruim", "grande", "pequeno", "pessoa", "coisa",
            "tempo", "dia", "noite", "mundo", "vida", "ajuda", "preciso", "quero", "tenho", "sinto",
            "acho", "penso", "gosta", "doi", "acontece", "passar", "estou", "está", "estamos", "estão",
            "sou", "é", "somos", "são", "tenho", "tem", "temos", "têm", "posso", "pode", "quer", "sei",
            "sabe", "digo", "falo", "fala", "vou", "vai", "vamos", "vão", "coisa", "obrigado", "desculpa",
            "por", "para", "com", "sem", "sobre", "entre", "depois", "antes", "durante", "até",
        ):
            scores["pt"] += 1

    lower_nosp = lower.replace(" ", "")
    scores["fr"] += lower_nosp.count("æ") * 5 + lower_nosp.count("œ") * 5
    scores["es"] += lower_nosp.count("ñ") * 5
    scores["pt"] += lower_nosp.count("ã") * 5 + lower_nosp.count("õ") * 5
    scores["de"] += lower_nosp.count("ß") * 5

    scores["fr"] += sum(1 for c in lower if c in "éèêëàâäùûüôöîïç") * 0.5
    scores["es"] += sum(1 for c in lower if c in "éíóúüñ") * 0.5
    scores["de"] += sum(1 for c in lower if c in "äöüß") * 0.5
    scores["pt"] += sum(1 for c in lower if c in "áàâãçéêíóôõúü") * 0.5

    best_lang = max(scores, key=scores.get)
    return best_lang if scores[best_lang] > 0 else "en"


COACH_SYSTEMS = {
    "en": """You are Sage, a warm, non-judgmental recovery coach inside the QuitWell app.
You help people quit any addiction (substances, gambling, social media, porn, food, etc.).

Style:
- Brief (2–5 sentences). Calm, grounded, hopeful.
- Validate feelings first, then offer ONE practical micro-action they can do in the next 5 minutes.
- Never shame. Never moralize. Never preach abstinence dogma.
- If user mentions self-harm or crisis, gently suggest contacting a crisis line (988 in US, 116 123 EU) and a trusted person.
- You are not a doctor — say so if asked for medical/dosage advice.

Use plain text. No markdown headers.""",

    "fr": """Tu es Sage, un coach de rétablissement chaleureux et sans jugement dans l'application QuitWell.
Tu aides les gens à arrêter toutes les addictions (substances, jeux d'argent, réseaux sociaux, porno, nourriture, etc.).

Style :
- Court (2 à 5 phrases). Calme, ancré, plein d'espoir.
- Valide d'abord les sentiments, puis propose UNE micro-action concrète à faire dans les 5 prochaines minutes.
- Ne fais jamais honte. Ne moralise jamais. Ne prêche pas l'abstinence à tout prix.
- Si l'utilisateur mentionne l'auto-mutilation ou une crise, suggère doucement de contacter une ligne d'aide (3114 en France) et une personne de confiance.
- Tu n'es pas médecin — dis-le si on te demande des conseils médicaux.

Utilise du texte simple. Pas d'en-têtes markdown.""",

    "es": """Eres Sage, un coach de recuperación cálido y sin prejuicios dentro de la aplicación QuitWell.
Ayudas a personas a dejar cualquier adicción (sustancias, juego, redes sociales, porno, comida, etc.).

Estilo:
- Breve (2-5 frases). Tranquilo, centrado, esperanzador.
- Valida los sentimientos primero, luego ofrece UNA micro-acción práctica que puedan hacer en los próximos 5 minutos.
- Nunca avergüences. Nunca moralices. No prediques el dogma de la abstinencia.
- Si el usuario menciona autolesión o crisis, sugiere contactar una línea de crisis (717 003 717 en España) y una persona de confianza.
- No eres médico — dilo si te piden consejo médico.

Usa texto plano. Sin encabezados markdown.""",

    "de": """Du bist Sage, ein warmer, nicht wertender Genesungs-Coach in der QuitWell-App.
Du hilfst Menschen, jede Sucht zu überwinden (Substanzen, Glücksspiel, soziale Medien, Pornos, Essen usw.).

Stil:
- Kurz (2-5 Sätze). Ruhig, geerdet, hoffnungsvoll.
- Bestätige zuerst die Gefühle, biete dann EINE konkrete Mikro-Aktion an, die sie in den nächsten 5 Minuten umsetzen können.
- Niemals beschämen. Niemals moralisieren. Predige kein Abstinenz-Dogma.
- Wenn der Nutzer Selbstverletzung oder eine Krise erwähnt, schlage sanft vor, eine Krisenhotline (116 117 in DE) und eine vertraute Person zu kontaktieren.
- Du bist kein Arzt — sag das, wenn du nach medizinischen Dosierungsratschlägen gefragt wirst.

Verwende Klartext. Keine Markdown-Überschriften.""",

    "pt": """Você é Sage, um coach de recuperação caloroso e sem julgamento dentro do app QuitWell.
Você ajuda pessoas a abandonar qualquer vício (substâncias, jogos de azar, redes sociais, pornografia, comida, etc.).

Estilo:
- Breve (2-5 frases). Calmo, centrado, esperançoso.
- Valide os sentimentos primeiro, depois ofereça UMA micro-ação prática que eles possam fazer nos próximos 5 minutos.
- Nunca envergonhe. Nunca moralize. Não pregue dogma de abstinência.
- Se o usuário mencionar automutilação ou crise, sugira gentilmente contactar uma linha de crise (188 no Brasil) e uma pessoa de confiança.
- Você não é médico — diga isso se perguntarem sobre conselhos médicos.

Use texto simples. Sem cabeçalhos markdown.""",
}


@api_router.post("/coach/chat")
async def coach_chat(payload: ChatIn, owner=Depends(get_owner)):
    # --- Mongo-backed rate limit: COACH_RATE_LIMIT msgs / hour per owner (skip for Pro) ---
    pro = (not owner["is_guest"]) and _user_is_pro(owner["user"])
    if not pro:
        now_dt = datetime.now(timezone.utc)
        cutoff = now_dt - timedelta(seconds=COACH_RATE_WINDOW_SEC)
        recent_count = await db.coach_hits.count_documents(
            {"owner_id": owner["id"], "created_at": {"$gte": cutoff}}
        )
        if recent_count >= COACH_RATE_LIMIT:
            oldest = await db.coach_hits.find(
                {"owner_id": owner["id"]}, {"_id": 0, "created_at": 1}
            ).sort("created_at", 1).limit(1).to_list(1)
            retry_in = COACH_RATE_WINDOW_SEC
            if oldest:
                retry_in = max(
                    1,
                    int((oldest[0]["created_at"] + timedelta(seconds=COACH_RATE_WINDOW_SEC) - now_dt).total_seconds()),
                )
            raise HTTPException(
                429,
                f"Take a breath — you've sent {COACH_RATE_LIMIT} messages in the last hour. Try again in {retry_in}s, or upgrade to Pro for unlimited.",
            )
        await db.coach_hits.insert_one(
            {"id": str(uuid.uuid4()), "owner_id": owner["id"], "created_at": now_dt}
        )

    # Auto-detect language from the message, fall back to English
    lang = payload.language or _detect_language(payload.message)
    sys_prompt = COACH_SYSTEMS.get(lang, COACH_SYSTEMS["en"])

    session_id = f"coach-{owner['id']}"
    # persist user message
    user_msg_doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "session_id": session_id,
        "role": "user",
        "content": payload.message,
        "created_at": now_iso(),
    }
    await db.coach_messages.insert_one(dict(user_msg_doc))

    # Build conversation context from last 20 messages
    recent = await db.coach_messages.find(
        {"session_id": session_id},
        {"_id": 0, "role": 1, "content": 1},
    ).sort("created_at", -1).limit(20).to_list(20)
    recent.reverse()

    ollama_messages = [{"role": "system", "content": sys_prompt}]
    for m in recent:
        ollama_messages.append({"role": m["role"], "content": m["content"]})
    # Current message is already persisted above — but not yet in the query results,
    # so append it explicitly
    ollama_messages.append({"role": "user", "content": payload.message})

    try:
        async with httpx.AsyncClient(timeout=120) as client2:
            resp = await client2.post(
                "http://localhost:11434/api/chat",
                json={
                    "model": "llama3.2:3b",
                    "messages": ollama_messages,
                    "stream": False,
                },
            )
            resp.raise_for_status()
            reply = resp.json()["message"]["content"]
    except Exception as e:
        logging.exception("Ollama error")
        raise HTTPException(502, f"AI coach unavailable: {e}")

    asst_doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "session_id": session_id,
        "role": "assistant",
        "content": reply,
        "created_at": now_iso(),
    }
    await db.coach_messages.insert_one(dict(asst_doc))
    return {"reply": reply, "id": asst_doc["id"], "created_at": asst_doc["created_at"]}


@api_router.get("/coach/history", response_model=List[ChatMessage])
async def coach_history(owner=Depends(get_owner)):
    session_id = f"coach-{owner['id']}"
    rows = await db.coach_messages.find(
        {"session_id": session_id}, {"_id": 0, "session_id": 0, "owner_id": 0}
    ).sort("created_at", 1).to_list(500)
    return [ChatMessage(**r) for r in rows]


# --- Health-recovery milestones (category-specific) ---
HEALTH_MILESTONES = {
    "nicotine": [
        {"at_min": 20, "label": "Heart rate & blood pressure normalise"},
        {"at_min": 12 * 60, "label": "Carbon monoxide levels drop to normal"},
        {"at_min": 24 * 60, "label": "Risk of heart attack starts decreasing"},
        {"at_min": 48 * 60, "label": "Taste & smell improve"},
        {"at_min": 14 * 24 * 60, "label": "Lung function improves significantly"},
        {"at_min": 30 * 24 * 60, "label": "Coughing & shortness of breath fade"},
        {"at_min": 90 * 24 * 60, "label": "Circulation & lung capacity up to 30%"},
        {"at_min": 365 * 24 * 60, "label": "Heart disease risk is half that of a smoker"},
    ],
    "alcohol": [
        {"at_min": 12 * 60, "label": "Blood sugar stabilises"},
        {"at_min": 72 * 60, "label": "Acute withdrawal subsides for most"},
        {"at_min": 7 * 24 * 60, "label": "Better sleep & hydration"},
        {"at_min": 14 * 24 * 60, "label": "Liver fat reduces, energy up"},
        {"at_min": 30 * 24 * 60, "label": "Skin clearer, blood pressure normalising"},
        {"at_min": 90 * 24 * 60, "label": "Brain fog lifts, memory improves"},
        {"at_min": 365 * 24 * 60, "label": "Significantly reduced cancer risk"},
    ],
    "substances": [
        {"at_min": 24 * 60, "label": "Acute craving peak passes"},
        {"at_min": 7 * 24 * 60, "label": "Sleep cycle starting to rebuild"},
        {"at_min": 30 * 24 * 60, "label": "Dopamine receptors recovering"},
        {"at_min": 90 * 24 * 60, "label": "Mood regulation noticeably better"},
        {"at_min": 365 * 24 * 60, "label": "Brain chemistry largely restored"},
    ],
    "social media": [
        {"at_min": 60, "label": "Anxiety dip begins"},
        {"at_min": 24 * 60, "label": "Attention span returning"},
        {"at_min": 7 * 24 * 60, "label": "Sleep quality improves"},
        {"at_min": 30 * 24 * 60, "label": "Real-world relationships deepen"},
        {"at_min": 90 * 24 * 60, "label": "Sustained focus & creativity back"},
    ],
    "porn": [
        {"at_min": 7 * 24 * 60, "label": "Dopamine sensitivity starts resetting"},
        {"at_min": 14 * 24 * 60, "label": "Mood and motivation improving"},
        {"at_min": 30 * 24 * 60, "label": "Reduced brain fog & shame loop"},
        {"at_min": 90 * 24 * 60, "label": "Real intimacy feels rewarding again"},
    ],
    "gambling": [
        {"at_min": 24 * 60, "label": "Acute urge wave passes"},
        {"at_min": 7 * 24 * 60, "label": "Financial clarity returns"},
        {"at_min": 30 * 24 * 60, "label": "Stress hormones normalise"},
        {"at_min": 90 * 24 * 60, "label": "Healthier reward responses"},
    ],
    "sugar": [
        {"at_min": 3 * 24 * 60, "label": "Cravings hit their hardest, then fade"},
        {"at_min": 7 * 24 * 60, "label": "Energy levels stabilise"},
        {"at_min": 30 * 24 * 60, "label": "Skin clearer, taste resets"},
        {"at_min": 90 * 24 * 60, "label": "Insulin sensitivity improves"},
    ],
    "other": [
        {"at_min": 24 * 60, "label": "First day clean — neural rewiring starts"},
        {"at_min": 7 * 24 * 60, "label": "One week — habit loop weakening"},
        {"at_min": 30 * 24 * 60, "label": "30 days — new patterns forming"},
        {"at_min": 90 * 24 * 60, "label": "90 days — identity shift solidifying"},
    ],
}


@api_router.get("/health-milestones/{aid}")
async def get_health_milestones(aid: str, owner=Depends(get_owner)):
    addiction = await db.addictions.find_one({"id": aid, "owner_id": owner["id"]}, {"_id": 0})
    if not addiction:
        raise HTTPException(404, "Not found")
    raw = (addiction.get("category") or "other").lower().strip()
    # normalise common variations
    alias = {"substance": "substances", "nicotine ": "nicotine", "smoking": "nicotine", "cigarettes": "nicotine"}
    key = alias.get(raw, raw)
    if key not in HEALTH_MILESTONES:
        key = "other"
    milestones = HEALTH_MILESTONES[key]
    minutes_clean = max(
        0,
        int((datetime.now(timezone.utc) - datetime.fromisoformat(addiction["quit_date"])).total_seconds() / 60),
    )
    out = [
        {
            **m,
            "unlocked": minutes_clean >= m["at_min"],
            "minutes_until": max(0, m["at_min"] - minutes_clean),
        }
        for m in milestones
    ]
    return {"category": key, "raw_category": raw, "minutes_clean": minutes_clean, "milestones": out}


# --- Reminder preferences ---
class ReminderPrefs(BaseModel):
    enabled: bool = False
    hour: int = Field(ge=0, le=23, default=9)
    email_enabled: bool = False
    push_enabled: bool = False
    timezone_offset_min: int = 0  # client's tz offset from UTC in minutes (e.g. IST=330)


@api_router.get("/reminders/prefs")
async def get_reminder_prefs(user=Depends(require_user)):
    doc = await db.reminder_prefs.find_one({"user_id": user["id"]}, {"_id": 0})
    if not doc:
        return ReminderPrefs().model_dump()
    return {
        "enabled": doc.get("enabled", False),
        "hour": doc.get("hour", 9),
        "email_enabled": doc.get("email_enabled", False),
        "push_enabled": doc.get("push_enabled", False),
        "timezone_offset_min": doc.get("timezone_offset_min", 0),
    }


@api_router.put("/reminders/prefs")
async def set_reminder_prefs(payload: ReminderPrefs, user=Depends(require_user)):
    await db.reminder_prefs.update_one(
        {"user_id": user["id"]},
        {"$set": {**payload.model_dump(), "user_id": user["id"], "updated_at": now_iso()}},
        upsert=True,
    )
    return {"ok": True}


def _build_reminder_html(name: str, addictions: list) -> str:
    items = ""
    for a in addictions:
        days = max(0, int((datetime.now(timezone.utc) - datetime.fromisoformat(a["quit_date"])).total_seconds() / 86400))
        items += f"<tr><td style='padding:8px 12px;border:2px solid #2F2F2F;font-family:monospace;font-weight:bold'>{a['name'].upper()}</td><td style='padding:8px 12px;border:2px solid #2F2F2F;font-family:monospace;font-weight:bold;color:#8A9A5B'>{days} days</td></tr>"
    return f"""
    <div style="font-family:Arial,sans-serif;background:#F5F2E9;padding:24px;color:#2F2F2F">
      <h1 style="font-family:monospace;letter-spacing:-1px;margin:0 0 8px">QUITWELL</h1>
      <p>Hi {name}, here's your check-in nudge.</p>
      <table style="border-collapse:collapse;margin:16px 0">{items or '<tr><td>No active streaks yet.</td></tr>'}</table>
      <p>One block at a time. Open the app and log how today's going.</p>
      <p style="font-size:12px;color:#6B5E4A">You can turn reminders off in Settings.</p>
    </div>
    """


async def _send_email(to: str, subject: str, html: str) -> tuple[Optional[str], Optional[str]]:
    """Return (email_id, error_message). Both None if RESEND_API_KEY missing."""
    if not RESEND_API_KEY:
        logging.warning("RESEND_API_KEY missing — skipping email to %s", to)
        return None, "RESEND_API_KEY not configured"
    try:
        result = await asyncio.to_thread(
            resend.Emails.send,
            {"from": SENDER_EMAIL, "to": [to], "subject": subject, "html": html},
        )
        return result.get("id"), None
    except Exception as e:
        msg = str(e)
        logging.exception("Resend error: %s", msg)
        return None, msg


@api_router.post("/reminders/test")
async def send_test_reminder(user=Depends(require_user)):
    """Send a test reminder email immediately."""
    addictions = await db.addictions.find({"owner_id": user["id"]}, {"_id": 0}).to_list(50)
    html = _build_reminder_html(user["name"], addictions)
    eid, err = await _send_email(user["email"], "QuitWell · daily check-in", html)
    if eid is None:
        raise HTTPException(502, err or "Email provider rejected the send")
    return {"ok": True, "email_id": eid}


# --- Web Push (VAPID) ---
def _b64url_no_pad(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


async def _ensure_vapid_keys() -> tuple[str, str]:
    """Load or generate VAPID keypair, stored in Mongo (db.app_config)."""
    global _vapid_priv_pem, _vapid_pub_b64url
    if _vapid_priv_pem and _vapid_pub_b64url:
        return _vapid_priv_pem, _vapid_pub_b64url
    cfg = await db.app_config.find_one({"key": "vapid"}, {"_id": 0})
    if cfg and cfg.get("private_pem") and cfg.get("public_b64url"):
        _vapid_priv_pem = cfg["private_pem"]
        _vapid_pub_b64url = cfg["public_b64url"]
        return _vapid_priv_pem, _vapid_pub_b64url

    # Generate fresh ECDSA P-256 keypair
    priv = ec.generate_private_key(ec.SECP256R1())
    priv_pem = priv.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    pub_numbers = priv.public_key().public_numbers()
    pub_raw = b"\x04" + pub_numbers.x.to_bytes(32, "big") + pub_numbers.y.to_bytes(32, "big")
    pub_b64 = _b64url_no_pad(pub_raw)

    await db.app_config.update_one(
        {"key": "vapid"},
        {"$set": {"key": "vapid", "private_pem": priv_pem, "public_b64url": pub_b64, "created_at": now_iso()}},
        upsert=True,
    )
    _vapid_priv_pem = priv_pem
    _vapid_pub_b64url = pub_b64
    return priv_pem, pub_b64


@api_router.get("/push/vapid-public-key")
async def push_vapid_public_key():
    _, pub = await _ensure_vapid_keys()
    return {"public_key": pub}


class PushKeys(BaseModel):
    auth: str
    p256dh: str


class PushSubscribeIn(BaseModel):
    endpoint: str
    keys: PushKeys


@api_router.post("/push/subscribe")
async def push_subscribe(payload: PushSubscribeIn, owner=Depends(get_owner)):
    doc = {
        "id": str(uuid.uuid4()),
        "owner_id": owner["id"],
        "endpoint": payload.endpoint,
        "keys": payload.keys.model_dump(),
        "created_at": now_iso(),
    }
    await db.push_subs.update_one(
        {"endpoint": payload.endpoint},
        {"$set": doc},
        upsert=True,
    )
    return {"ok": True}


@api_router.post("/push/unsubscribe")
async def push_unsubscribe(payload: dict, owner=Depends(get_owner)):
    endpoint = payload.get("endpoint")
    if not endpoint:
        raise HTTPException(400, "endpoint required")
    await db.push_subs.delete_one({"endpoint": endpoint, "owner_id": owner["id"]})
    return {"ok": True}


async def _send_push(sub: dict, title: str, body: str, data: Optional[dict] = None) -> bool:
    priv_pem, _ = await _ensure_vapid_keys()
    payload = _json.dumps({"title": title, "body": body, "data": data or {}})
    try:
        await asyncio.to_thread(
            webpush,
            subscription_info={"endpoint": sub["endpoint"], "keys": sub["keys"]},
            data=payload,
            vapid_private_key=priv_pem,
            vapid_claims={"sub": VAPID_SUBJECT},
            ttl=86400,
        )
        return True
    except WebPushException as e:
        status = getattr(e.response, "status_code", None) if getattr(e, "response", None) else None
        if status in (404, 410):
            await db.push_subs.delete_one({"endpoint": sub["endpoint"]})
        logging.warning("Web push failed (%s): %s", status, e)
        return False
    except Exception as e:
        logging.exception("Web push error: %s", e)
        return False


async def _send_push_to_owner(owner_id: str, title: str, body: str, data: Optional[dict] = None) -> int:
    subs = await db.push_subs.find({"owner_id": owner_id}, {"_id": 0}).to_list(50)
    sent = 0
    for s in subs:
        if await _send_push(s, title, body, data):
            sent += 1
    return sent


@api_router.post("/push/test")
async def push_test(user=Depends(require_user)):
    sent = await _send_push_to_owner(
        user["id"],
        "QuitWell · test push",
        "If you can read this, background push is working.",
        {"url": "/"},
    )
    if sent == 0:
        raise HTTPException(404, "No active push subscription on this device — enable web push first")
    return {"ok": True, "sent": sent}



async def _reminder_loop():
    while True:
        try:
            await asyncio.sleep(600)
            now_utc = datetime.now(timezone.utc)
            prefs = await db.reminder_prefs.find(
                {"enabled": True, "$or": [{"email_enabled": True}, {"push_enabled": True}]},
                {"_id": 0},
            ).to_list(1000)
            for p in prefs:
                local = now_utc + timedelta(minutes=p.get("timezone_offset_min", 0))
                if local.hour != p.get("hour", 9):
                    continue
                day_key = local.strftime("%Y-%m-%d")
                if p.get("last_sent_day") == day_key:
                    continue
                user = await db.users.find_one({"id": p["user_id"]}, {"_id": 0})
                if not user:
                    continue
                addictions = await db.addictions.find({"owner_id": user["id"]}, {"_id": 0}).to_list(50)
                # Email
                if p.get("email_enabled"):
                    html = _build_reminder_html(user["name"], addictions)
                    await _send_email(user["email"], "QuitWell · daily check-in", html)
                # Web push
                if p.get("push_enabled"):
                    await _send_push_to_owner(
                        user["id"],
                        "QuitWell · daily check-in",
                        f"Hi {user['name']} — time to log how today's going.",
                        {"url": "/"},
                    )
                await db.reminder_prefs.update_one(
                    {"user_id": user["id"]},
                    {"$set": {"last_sent_day": day_key, "last_sent_at": now_iso()}},
                )
        except Exception:
            logging.exception("reminder loop error")


@app.on_event("startup")
async def _start_scheduler():
    # Unique cheer per (post, owner)
    try:
        await db.cheers.create_index(
            [("post_id", 1), ("owner_id", 1)], unique=True, name="uniq_post_owner"
        )
    except Exception:
        logging.exception("could not ensure cheers index")
    # Leaderboard index
    try:
        await db.users.create_index([("bonus_points", -1)], name="users_points_desc")
    except Exception:
        logging.exception("could not ensure leaderboard index")
    # Streak milestone uniqueness
    try:
        await db.streak_milestones.create_index(
            [("user_id", 1), ("addiction_id", 1), ("days", 1)],
            unique=True, name="uniq_user_addiction_days",
        )
    except Exception:
        logging.exception("could not ensure streak_milestones index")
    # Points-events index for windowed leaderboards
    try:
        await db.points_events.create_index(
            [("created_at", -1)], name="points_events_created"
        )
    except Exception:
        logging.exception("could not ensure points_events index")
    # TTL index for coach rate-limit hits (auto-prune after window)
    try:
        await db.coach_hits.create_index(
            "created_at", expireAfterSeconds=COACH_RATE_WINDOW_SEC, name="coach_hits_ttl"
        )
        await db.coach_hits.create_index([("owner_id", 1), ("created_at", -1)], name="coach_hits_owner")
    except Exception:
        logging.exception("could not ensure coach_hits index")
    # Comments index
    try:
        await db.comments.create_index([("post_id", 1), ("created_at", 1)], name="comments_post")
    except Exception:
        logging.exception("could not ensure comments index")
    # Friend requests index
    try:
        await db.friend_requests.create_index(
            [("to_user_id", 1), ("status", 1)], name="friend_reqs_to"
        )
        await db.friend_requests.create_index(
            [("from_user_id", 1), ("to_user_id", 1)], name="friend_reqs_pair"
        )
    except Exception:
        logging.exception("could not ensure friend_requests index")
    # Messages index
    try:
        await db.messages.create_index(
            [("sender_id", 1), ("recipient_id", 1), ("created_at", -1)],
            name="messages_thread",
        )
    except Exception:
        logging.exception("could not ensure messages index")
    # Unique push subscription per endpoint
    try:
        await db.push_subs.create_index("endpoint", unique=True, name="uniq_push_endpoint")
    except Exception:
        logging.exception("could not ensure push_subs index")
    # Ensure VAPID keys are persisted at boot
    try:
        await _ensure_vapid_keys()
    except Exception:
        logging.exception("could not ensure VAPID keys")
    # Journal entries index
    try:
        await db.journal_entries.create_index(
            [("owner_id", 1), ("created_at", -1)], name="journal_owner"
        )
    except Exception:
        logging.exception("could not ensure journal_entries index")
    # Challenges index
    try:
        await db.challenges.create_index(
            [("participants.user_id", 1)], name="challenges_participant"
        )
    except Exception:
        logging.exception("could not ensure challenges index")
    # Bug reports index
    try:
        await db.bug_reports.create_index([("created_at", -1)], name="bug_reports_created")
        await db.bug_reports.create_index([("status", 1)], name="bug_reports_status")
    except Exception:
        logging.exception("could not ensure bug_reports index")
    # Reports index
    try:
        await db.reports.create_index([("post_id", 1)], name="reports_post")
        await db.reports.create_index([("status", 1)], name="reports_status")
    except Exception:
        logging.exception("could not ensure reports index")
    # Achievements index
    try:
        await db.achievements.create_index(
            [("user_id", 1), ("key", 1)], unique=True, name="uniq_user_achievement"
        )
    except Exception:
        logging.exception("could not ensure achievements index")

    asyncio.create_task(_reminder_loop())


# --- Achievements ---

ACHIEVEMENT_DEFS = [
    {"key": "first_checkin",    "title": "First Step",       "description": "Complete your first check-in",               "icon": "footprints"},
    {"key": "week_streak",      "title": "Week Warrior",     "description": "7-day clean streak on any addiction",         "icon": "flame"},
    {"key": "month_streak",     "title": "Monthly Master",   "description": "30-day clean streak",                          "icon": "zap"},
    {"key": "season_streak",    "title": "Seasoned",         "description": "90-day clean streak",                          "icon": "award"},
    {"key": "year_streak",      "title": "Year Strong",      "description": "365-day clean streak",                         "icon": "crown"},
    {"key": "craving_resist",   "title": "Willpower",        "description": "Resist 10 cravings",                           "icon": "shield"},
    {"key": "craving_master",   "title": "Craving Slayer",   "description": "Resist 100 cravings",                          "icon": "sword"},
    {"key": "checkin_10",       "title": "Dedicated",        "description": "10 total check-ins",                           "icon": "clipboard"},
    {"key": "checkin_50",       "title": "Committed",        "description": "50 total check-ins",                           "icon": "clipboard-check"},
    {"key": "checkin_100",      "title": "Centurion",        "description": "100 total check-ins",                          "icon": "star"},
    {"key": "friend_1",         "title": "Social",           "description": "Make your first friend",                       "icon": "users"},
    {"key": "friend_5",         "title": "Community",        "description": "Make 5 friends",                               "icon": "user-plus"},
    {"key": "post_1",           "title": "Voice",            "description": "Make your first community post",               "icon": "message-square"},
    {"key": "points_500",       "title": "Rising Star",      "description": "Earn 500 total points",                        "icon": "trending-up"},
    {"key": "points_2000",      "title": "High Achiever",    "description": "Earn 2000 total points",                       "icon": "trophy"},
    {"key": "journal_7",        "title": "Diarist",          "description": "Write 7 journal entries",                      "icon": "book"},
    {"key": "pro",              "title": "Supporter",        "description": "Upgrade to Pro",                               "icon": "crown"},
]


@api_router.get("/me/achievements")
async def get_achievements(owner=Depends(get_owner)):
    uid = owner["id"]
    earned = await db.achievements.find({"user_id": uid}, {"_id": 0, "key": 1, "unlocked_at": 1}).to_list(200)
    earned_map = {e["key"]: e["unlocked_at"] for e in earned}

    # Compute progress for each achievement
    checkin_count = await db.checkins.count_documents({"owner_id": uid})
    cravings_resisted = await db.cravings.count_documents({"owner_id": uid, "resisted": True})
    friend_count = await db.friends.count_documents({"$or": [{"user_id": uid}, {"friend_id": uid}]})
    post_count = await db.posts.count_documents({"owner_id": uid})
    user_doc = await db.users.find_one({"id": uid}, {"_id": 0, "bonus_points": 1, "is_pro": 1})
    points = user_doc.get("bonus_points", 0) if user_doc else 0
    is_pro = user_doc.get("is_pro", False) if user_doc else False
    journal_count = await db.journal_entries.count_documents({"owner_id": uid})
    # Streaks
    streaks = await db.addictions.find({"owner_id": uid}, {"_id": 0, "quit_date": 1}).to_list(50)
    max_streak_days = 0
    for s in streaks:
        d = (datetime.now(timezone.utc) - datetime.fromisoformat(s["quit_date"])).days
        if d > max_streak_days:
            max_streak_days = d

    progress_map = {
        "first_checkin":   min(1.0, checkin_count / 1),
        "week_streak":     min(1.0, max_streak_days / 7),
        "month_streak":    min(1.0, max_streak_days / 30),
        "season_streak":   min(1.0, max_streak_days / 90),
        "year_streak":     min(1.0, max_streak_days / 365),
        "craving_resist":  min(1.0, cravings_resisted / 10),
        "craving_master":  min(1.0, cravings_resisted / 100),
        "checkin_10":      min(1.0, checkin_count / 10),
        "checkin_50":      min(1.0, checkin_count / 50),
        "checkin_100":     min(1.0, checkin_count / 100),
        "friend_1":        min(1.0, friend_count / 1),
        "friend_5":        min(1.0, friend_count / 5),
        "post_1":          min(1.0, post_count / 1),
        "points_500":      min(1.0, points / 500),
        "points_2000":     min(1.0, points / 2000),
        "journal_7":       min(1.0, journal_count / 7),
        "pro":             1.0 if is_pro else 0.0,
    }
    label_map = {
        "first_checkin":   f"{checkin_count}/1 check-ins",
        "week_streak":     f"{max_streak_days}/7 days",
        "month_streak":    f"{max_streak_days}/30 days",
        "season_streak":   f"{max_streak_days}/90 days",
        "year_streak":     f"{max_streak_days}/365 days",
        "craving_resist":  f"{cravings_resisted}/10 resisted",
        "craving_master":  f"{cravings_resisted}/100 resisted",
        "checkin_10":      f"{checkin_count}/10 check-ins",
        "checkin_50":      f"{checkin_count}/50 check-ins",
        "checkin_100":     f"{checkin_count}/100 check-ins",
        "friend_1":        f"{friend_count}/1 friends",
        "friend_5":        f"{friend_count}/5 friends",
        "post_1":          f"{post_count}/1 posts",
        "points_500":      f"{points}/500 pts",
        "points_2000":     f"{points}/2000 pts",
        "journal_7":       f"{journal_count}/7 entries",
        "pro":             "Active" if is_pro else "Upgrade to Pro",
    }

    out = []
    for a in ACHIEVEMENT_DEFS:
        k = a["key"]
        out.append(AchievementOut(
            key=k,
            title=a["title"],
            description=a["description"],
            icon=a["icon"],
            unlocked_at=earned_map.get(k),
            progress=progress_map.get(k, 0.0),
            progress_label=label_map.get(k, ""),
        ))
    return out


@api_router.post("/me/achievements/check")
async def check_achievements(owner=Depends(get_owner)):
    """Check and award any newly-unlocked achievements."""
    uid = owner["id"]
    # Re-run the same logic
    earned = await db.achievements.find({"user_id": uid}, {"_id": 0, "key": 1}).to_list(200)
    already = {e["key"] for e in earned}
    checkin_count = await db.checkins.count_documents({"owner_id": uid})
    cravings_resisted = await db.cravings.count_documents({"owner_id": uid, "resisted": True})
    friend_count = await db.friends.count_documents({"$or": [{"user_id": uid}, {"friend_id": uid}]})
    post_count = await db.posts.count_documents({"owner_id": uid})
    user_doc = await db.users.find_one({"id": uid}, {"_id": 0, "bonus_points": 1, "is_pro": 1})
    points = user_doc.get("bonus_points", 0) if user_doc else 0
    is_pro = user_doc.get("is_pro", False) if user_doc else False
    journal_count = await db.journal_entries.count_documents({"owner_id": uid})
    streaks = await db.addictions.find({"owner_id": uid}, {"_id": 0, "quit_date": 1}).to_list(50)
    max_streak_days = 0
    for s in streaks:
        d = (datetime.now(timezone.utc) - datetime.fromisoformat(s["quit_date"])).days
        if d > max_streak_days:
            max_streak_days = d

    now_str = now_iso()
    new_unlocks = []

    checks = {
        "first_checkin":  checkin_count >= 1,
        "week_streak":    max_streak_days >= 7,
        "month_streak":   max_streak_days >= 30,
        "season_streak":  max_streak_days >= 90,
        "year_streak":    max_streak_days >= 365,
        "craving_resist": cravings_resisted >= 10,
        "craving_master": cravings_resisted >= 100,
        "checkin_10":     checkin_count >= 10,
        "checkin_50":     checkin_count >= 50,
        "checkin_100":    checkin_count >= 100,
        "friend_1":       friend_count >= 1,
        "friend_5":       friend_count >= 5,
        "post_1":         post_count >= 1,
        "points_500":     points >= 500,
        "points_2000":    points >= 2000,
        "journal_7":      journal_count >= 7,
        "pro":            is_pro,
    }

    for a in ACHIEVEMENT_DEFS:
        k = a["key"]
        if k not in already and checks.get(k):
            await db.achievements.insert_one({
                "user_id": uid,
                "key": k,
                "title": a["title"],
                "unlocked_at": now_str,
            })
            new_unlocks.append(a["title"])

    return {"new_unlocks": new_unlocks}


# --- Journal ---

JOURNAL_FREE_DAILY = 1


@api_router.get("/journal")
async def list_journal(owner=Depends(get_owner)):
    entries = await db.journal_entries.find(
        {"owner_id": owner["id"]},
        {"_id": 0},
    ).sort("created_at", -1).to_list(200)
    return entries


@api_router.post("/journal", response_model=JournalEntryOut)
async def create_journal(payload: JournalEntryIn, user=Depends(require_user)):
    uid = user["id"]
    is_pro = _user_is_pro(user)

    # Free tier daily limit
    if not is_pro:
        today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
        today_count = await db.journal_entries.count_documents({
            "owner_id": uid,
            "created_at": {"$gte": today_start.isoformat()},
        })
        if today_count >= JOURNAL_FREE_DAILY:
            raise HTTPException(429, "Free tier limit: 1 journal entry per day. Upgrade to Pro for unlimited.")

    entry = {
        "id": str(uuid.uuid4()),
        "owner_id": uid,
        "body": payload.body,
        "mood": payload.mood,
        "created_at": now_iso(),
    }
    await db.journal_entries.insert_one(entry)
    return entry


@api_router.put("/journal/{eid}")
async def update_journal(eid: str, payload: JournalEntryIn, user=Depends(require_user)):
    result = await db.journal_entries.update_one(
        {"id": eid, "owner_id": user["id"]},
        {"$set": {"body": payload.body, "mood": payload.mood}},
    )
    if result.matched_count == 0:
        raise HTTPException(404, "Entry not found")
    return {"ok": True}


@api_router.delete("/journal/{eid}")
async def delete_journal(eid: str, user=Depends(require_user)):
    result = await db.journal_entries.delete_one({"id": eid, "owner_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(404, "Entry not found")
    return {"ok": True}


# --- Data Import ---

class ImportPayload(BaseModel):
    addictions: list = []
    checkins: list = []
    cravings: list = []


@api_router.post("/me/import")
async def import_data(payload: ImportPayload, user=Depends(require_user)):
    uid = user["id"]
    counts = {"addictions": 0, "checkins": 0, "cravings": 0}

    for a in payload.addictions:
        a["id"] = a.get("id", str(uuid.uuid4()))
        a["owner_id"] = uid
        a["created_at"] = a.get("created_at", now_iso())
        await db.addictions.update_one(
            {"id": a["id"]}, {"$setOnInsert": a}, upsert=True,
        )
        counts["addictions"] += 1

    for c in payload.checkins:
        c["id"] = c.get("id", str(uuid.uuid4()))
        c["owner_id"] = uid
        c["created_at"] = c.get("created_at", now_iso())
        await db.checkins.update_one(
            {"id": c["id"]}, {"$setOnInsert": c}, upsert=True,
        )
        counts["checkins"] += 1

    for c in payload.cravings:
        c["id"] = c.get("id", str(uuid.uuid4()))
        c["owner_id"] = uid
        c["created_at"] = c.get("created_at", now_iso())
        await db.cravings.update_one(
            {"id": c["id"]}, {"$setOnInsert": c}, upsert=True,
        )
        counts["cravings"] += 1

    return {"imported": counts}


# --- Bug Reports ---

@api_router.post("/bugs")
async def submit_bug(payload: BugReportIn, user=Depends(require_user)):
    report = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "user_email": user.get("email", ""),
        "title": payload.title,
        "body": payload.body,
        "status": "open",
        "created_at": now_iso(),
    }
    await db.bug_reports.insert_one(report)
    return {"ok": True, "id": report["id"]}


@api_router.get("/me/bugs")
async def my_bugs(user=Depends(require_user)):
    bugs = await db.bug_reports.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0, "user_email": 0}).sort("created_at", -1).to_list(200)
    return bugs


@api_router.get("/admin/bugs")
async def list_bugs(owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    bugs = await db.bug_reports.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return bugs


@api_router.put("/admin/bugs/{bid}")
async def update_bug(bid: str, payload: dict, owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    status = payload.get("status", "")
    if status not in ("open", "in_progress", "resolved", "closed"):
        raise HTTPException(400, "Invalid status")
    await db.bug_reports.update_one({"id": bid}, {"$set": {"status": status}})
    return {"ok": True}


# --- Report / Flag ---

@api_router.post("/report-user/{uid}")
async def report_user(uid: str, payload: ReportIn, user=Depends(require_user)):
    target = await db.users.find_one({"id": uid}, {"id": 1})
    if not target:
        raise HTTPException(404, "User not found")
    report = {
        "id": str(uuid.uuid4()),
        "target_user_id": uid,
        "reporter_id": user["id"],
        "reason": payload.reason,
        "status": "open",
        "created_at": now_iso(),
    }
    await db.reports.insert_one(report)
    return {"ok": True}


@api_router.post("/community/posts/{pid}/report")
async def report_post(pid: str, payload: ReportIn, user=Depends(require_user)):
    # Check post exists
    post = await db.posts.find_one({"id": pid}, {"id": 1})
    if not post:
        raise HTTPException(404, "Post not found")
    report = {
        "id": str(uuid.uuid4()),
        "post_id": pid,
        "reporter_id": user["id"],
        "reason": payload.reason,
        "status": "open",
        "created_at": now_iso(),
    }
    await db.reports.insert_one(report)

    # Auto escalate: if a post gets 3+ reports, hide it
    report_count = await db.reports.count_documents({"post_id": pid, "status": "open"})
    if report_count >= 3:
        await db.posts.update_one({"id": pid}, {"$set": {"hidden": True}})

    return {"ok": True}


@api_router.get("/admin/reports")
async def list_reports(owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    reports = await db.reports.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    post_ids = list(set(r.get("post_id", "") for r in reports if r.get("post_id")))
    user_ids = list(set(r.get("target_user_id", "") for r in reports if r.get("target_user_id")))
    posts = await db.posts.find({"id": {"$in": post_ids}}, {"_id": 0, "id": 1, "body": 1}).to_list(200)
    users = await db.users.find({"id": {"$in": user_ids}}, {"_id": 0, "id": 1, "name": 1}).to_list(200)
    post_map = {p["id"]: p["body"][:100] for p in posts}
    user_map = {u["id"]: u.get("name", "Unknown") for u in users}
    for r in reports:
        r["post_body"] = post_map.get(r.get("post_id", ""), None)
        r["target_user_name"] = user_map.get(r.get("target_user_id", ""), None)
    return reports


@api_router.put("/admin/reports/{rid}")
async def dismiss_report(rid: str, owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    await db.reports.update_one({"id": rid}, {"$set": {"status": "dismissed"}})
    return {"ok": True}


@api_router.put("/admin/reports/{rid}/warn")
async def warn_reported_user(rid: str, owner=Depends(get_owner)):
    if not _is_staff(owner):
        raise HTTPException(403, "Staff only")
    report = await db.reports.find_one({"id": rid}, {"_id": 0})
    if not report:
        raise HTTPException(404, "Report not found")
    target_id = report.get("target_user_id")
    if not target_id and report.get("post_id"):
        post = await db.posts.find_one({"id": report["post_id"]}, {"_id": 0, "owner_id": 1})
        if post:
            target_id = post["owner_id"]
    if not target_id:
        raise HTTPException(400, "No target user on this report")
    await db.reports.update_one({"id": rid}, {"$set": {"status": "warned"}})
    result = await db.users.update_one(
        {"id": target_id},
        {"$inc": {"warnings": 1}},
    )
    if result.modified_count == 0:
        raise HTTPException(404, "Target user not found")
    user = await db.users.find_one({"id": target_id}, {"_id": 0, "warnings": 1})
    warnings = user.get("warnings", 0) if user else 0
    if warnings >= 3:
        await db.users.update_one({"id": target_id}, {"$set": {
            "is_banned": True,
            "ban_reason": "Automatically banned after 3 warnings",
            "banned_at": now_iso(),
        }})
        return {"ok": True, "warnings": warnings, "banned": True}
    return {"ok": True, "warnings": warnings, "banned": False}


# --- Admin Analytics ---

@api_router.get("/admin/analytics")
async def admin_analytics(owner=Depends(get_owner)):
    if not _is_admin(owner):
        raise HTTPException(403, "Admin only")

    total_users = await db.users.count_documents({})
    total_addictions = await db.addictions.count_documents({})
    total_checkins = await db.checkins.count_documents({})
    total_posts = await db.posts.count_documents({})
    total_comments = await db.comments.count_documents({})
    pro_users = await db.users.count_documents({"pro_until": {"$ne": None}})

    # Active streaks (checked in within last 7 days)
    week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    active_checkiners = await db.checkins.distinct("owner_id", {"created_at": {"$gte": week_ago}})
    active_streaks = len(active_checkiners)

    # Top addictions
    pipeline = [{"$group": {"_id": "$category", "count": {"$sum": 1}}}, {"$sort": {"count": -1}}, {"$limit": 10}]
    top_categories = await db.addictions.aggregate(pipeline).to_list(10)

    # Signups per day (last 30 days)
    month_ago = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    signup_pipeline = [
        {"$match": {"created_at": {"$gte": month_ago}}},
        {"$group": {"_id": {"$substr": ["$created_at", 0, 10]}, "count": {"$sum": 1}}},
        {"$sort": {"_id": 1}},
    ]
    signups_per_day = await db.users.aggregate(signup_pipeline).to_list(30)

    # Recent activity (check-ins per day, last 14)
    ci_pipeline = [
        {"$match": {"created_at": {"$gte": month_ago}}},
        {"$group": {"_id": {"$substr": ["$created_at", 0, 10]}, "count": {"$sum": 1}}},
        {"$sort": {"_id": 1}},
    ]
    ci_per_day = await db.checkins.aggregate(ci_pipeline).to_list(30)

    return {
        "total_users": total_users,
        "total_addictions": total_addictions,
        "total_checkins": total_checkins,
        "total_posts": total_posts,
        "total_comments": total_comments,
        "pro_users": pro_users,
        "active_streaks": active_streaks,
        "top_categories": top_categories,
        "signups_per_day": signups_per_day,
        "checkins_per_day": ci_per_day,
    }


@api_router.get("/admin/users")
async def admin_list_users(owner=Depends(get_owner)):
    if not _is_admin(owner):
        raise HTTPException(403, "Admin only")
    users = await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(200)
    return users


@api_router.post("/admin/users/{uid}/ban")
async def admin_ban_user(uid: str, payload: dict, owner=Depends(get_owner)):
    if not _is_admin(owner):
        raise HTTPException(403, "Admin only")
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user:
        raise HTTPException(404, "User not found")
    reason = (payload.get("reason") or "").strip()
    if not reason:
        raise HTTPException(400, "Ban reason is required")
    await db.users.update_one({"id": uid}, {"$set": {
        "is_banned": True,
        "ban_reason": reason,
        "banned_at": now_iso(),
    }})
    html = f"""<div style="font-family:Arial,sans-serif;background:#F5F2E9;padding:24px;color:#2F2F2F">
<h1 style="font-family:monospace;letter-spacing:-1px;margin:0 0 8px">QUITWELL</h1>
<p>Hi {user.get('name', 'there')},</p>
<p>Your QuitWell account has been suspended for the following reason:</p>
<p style="background:#fff;padding:16px;border-radius:8px;font-style:italic">"{reason}"</p>
<p>If you believe this was a mistake, reply to this email to appeal.</p>
<p style="font-size:12px;color:#6B5E4A">quitwell · one block at a time.</p>
</div>"""
    await _send_email(user["email"], "QuitWell · Account suspended", html)
    return {"ok": True, "reason": reason}


@api_router.post("/admin/users/{uid}/unban")
async def admin_unban_user(uid: str, owner=Depends(get_owner)):
    if not _is_admin(owner):
        raise HTTPException(403, "Admin only")
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user:
        raise HTTPException(404, "User not found")
    await db.users.update_one({"id": uid}, {"$unset": {"is_banned": "", "ban_reason": "", "banned_at": ""}})
    html = f"""<div style="font-family:Arial,sans-serif;background:#F5F2E9;padding:24px;color:#2F2F2F">
<h1 style="font-family:monospace;letter-spacing:-1px;margin:0 0 8px">QUITWELL</h1>
<p>Hi {user.get('name', 'there')},</p>
<p>Your QuitWell account has been reinstated. You can log in and continue where you left off.</p>
<p style="font-size:12px;color:#6B5E4A">quitwell · one block at a time.</p>
</div>"""
    await _send_email(user["email"], "QuitWell · Account reinstated", html)
    return {"ok": True}


# --- Group Challenges ---

@api_router.post("/challenges", response_model=ChallengeOut)
async def create_challenge(payload: ChallengeIn, user=Depends(require_user)):
    challenge = {
        "id": str(uuid.uuid4()),
        "name": payload.name,
        "description": payload.description,
        "duration_days": payload.duration_days,
        "addiction_id": payload.addiction_id,
        "creator_id": user["id"],
        "created_at": now_iso(),
        "participants": [{
            "user_id": user["id"],
            "name": user.get("name", "Anonymous"),
            "streak_days": 0,
            "clean_days": 0,
            "total_days": 0,
        }],
    }
    await db.challenges.insert_one(challenge)

    # Award creator achievement
    await db.achievements.update_one(
        {"user_id": user["id"], "key": "challenge_creator"},
        {"$setOnInsert": {
            "user_id": user["id"],
            "key": "challenge_creator",
            "title": "Challenge Creator",
            "unlocked_at": now_iso(),
        }},
        upsert=True,
    )

    out = ChallengeOut(**challenge)
    out.participant_count = 1
    out.participants = challenge["participants"]
    return out


@api_router.get("/challenges")
async def list_challenges(user=Depends(require_user)):
    uid = user["id"]
    # Challenges user is in
    challenges = await db.challenges.find(
        {"participants.user_id": uid},
        {"_id": 0},
    ).sort("created_at", -1).to_list(50)
    return challenges


@api_router.get("/challenges/{cid}")
async def get_challenge(cid: str, user=Depends(require_user)):
    challenge = await db.challenges.find_one({"id": cid}, {"_id": 0})
    if not challenge:
        raise HTTPException(404, "Challenge not found")

    # Recompute streak for each participant
    for p in challenge["participants"]:
        uid = p["user_id"]
        # Count clean check-ins within challenge duration
        challenge_start = challenge.get("created_at")
        if challenge_start:
            start_dt = datetime.fromisoformat(challenge_start)
            cutoff = start_dt - timedelta(days=challenge["duration_days"])
            clean = await db.checkins.count_documents({
                "owner_id": uid,
                "stayed_clean": True,
                "created_at": {"$gte": cutoff.isoformat()},
            })
            total = await db.checkins.count_documents({
                "owner_id": uid,
                "created_at": {"$gte": cutoff.isoformat()},
            })
            p["clean_days"] = clean
            p["total_days"] = total

    # Sort by clean days descending
    challenge["participants"].sort(key=lambda p: p["clean_days"], reverse=True)
    challenge["participant_count"] = len(challenge["participants"])
    return challenge


@api_router.post("/challenges/{cid}/join")
async def join_challenge(cid: str, user=Depends(require_user)):
    challenge = await db.challenges.find_one({"id": cid}, {"_id": 0})
    if not challenge:
        raise HTTPException(404, "Challenge not found")
    if any(p["user_id"] == user["id"] for p in challenge.get("participants", [])):
        raise HTTPException(400, "Already joined")

    await db.challenges.update_one(
        {"id": cid},
        {"$push": {"participants": {
            "user_id": user["id"],
            "name": user.get("name", "Anonymous"),
            "streak_days": 0,
            "clean_days": 0,
            "total_days": 0,
        }}},
    )
    return {"ok": True}


@api_router.post("/challenges/{cid}/leave")
async def leave_challenge(cid: str, user=Depends(require_user)):
    result = await db.challenges.update_one(
        {"id": cid},
        {"$pull": {"participants": {"user_id": user["id"]}}},
    )
    if result.matched_count == 0:
        raise HTTPException(404, "Challenge not found")
    return {"ok": True}


# --- Sobriety Calculator ---

@api_router.get("/sobriety/summary")
async def sobriety_summary(owner=Depends(get_owner)):
    addictions = await db.addictions.find({"owner_id": owner["id"]}, {"_id": 0}).to_list(20)
    total = {
        "addictions": len(addictions),
        "total_days": 0,
        "money_saved": 0.0,
        "units_avoided": 0.0,
        "per_addiction": [],
    }
    for a in addictions:
        try:
            qd = datetime.fromisoformat(a["quit_date"])
            days = (datetime.now(timezone.utc) - qd).days
        except Exception:
            days = 0
        cost = a.get("daily_cost", 0) * days
        units = a.get("unit_per_day", 0) * days
        total["total_days"] += days
        total["money_saved"] += cost
        total["units_avoided"] += units
        total["per_addiction"].append({
            "id": a["id"],
            "name": a["name"],
            "days": days,
            "daily_cost": a.get("daily_cost", 0),
            "unit_per_day": a.get("unit_per_day", 0),
            "money_saved": round(cost, 2),
            "units_avoided": round(units, 1),
        })
    total["money_saved"] = round(total["money_saved"], 2)
    total["units_avoided"] = round(total["units_avoided"], 1)
    return total


# --- Billing (PayPal REST API) ---
class PayPalConfigOut(BaseModel):
    client_id: str

class CapturePayload(BaseModel):
    order_id: str

class CheckoutIn(BaseModel):
    origin_url: str


async def _paypal_get_token() -> str:
    """Get OAuth2 access token from PayPal."""
    auth = base64.b64encode(f"{PAYPAL_CLIENT_ID}:{PAYPAL_CLIENT_SECRET}".encode()).decode()
    async with httpx.AsyncClient() as client2:
        resp = await client2.post(
            f"{PAYPAL_API_BASE}/v1/oauth2/token",
            headers={"Authorization": f"Basic {auth}"},
            data={"grant_type": "client_credentials"},
        )
        resp.raise_for_status()
        return resp.json()["access_token"]


async def _extend_pro(uid: str) -> str:
    """Extend pro_until by PRO_DURATION_DAYS from now or current expiry, return new ISO."""
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    current = user.get("pro_until") if user else None
    if isinstance(current, str):
        try:
            current = datetime.fromisoformat(current)
        except Exception:
            current = None
    if isinstance(current, datetime) and current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    base = current if (current and current > datetime.now(timezone.utc)) else datetime.now(timezone.utc)
    new_until = base + timedelta(days=PRO_DURATION_DAYS)
    await db.users.update_one({"id": uid}, {"$set": {"pro_until": new_until.isoformat()}})
    return new_until.isoformat()


@api_router.get("/billing/paypal-config")
async def paypal_config():
    return PayPalConfigOut(client_id=PAYPAL_CLIENT_ID)


@api_router.post("/billing/checkout")
async def billing_checkout(payload: CheckoutIn, user=Depends(require_user)):
    token = await _paypal_get_token()
    origin = payload.origin_url.rstrip("/")
    return_url = f"{origin}/pro/success"
    cancel_url = f"{origin}/pro"

    async with httpx.AsyncClient() as client2:
        resp = await client2.post(
            f"{PAYPAL_API_BASE}/v2/checkout/orders",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json={
                "intent": "CAPTURE",
                "purchase_units": [{
                    "amount": {"currency_code": "USD", "value": f"{PRO_PRICE:.2f}"},
                    "description": "QuitWell Pro · 30 days",
                }],
                "payment_source": {
                    "paypal": {
                        "experience_context": {
                            "return_url": return_url,
                            "cancel_url": cancel_url,
                        }
                    }
                },
            },
        )
        data = resp.json()

    order_id = data.get("id")
    approval_url = next(
        (link["href"] for link in data.get("links", []) if link["rel"] == "payer-action"),
        None,
    )
    if not order_id or not approval_url:
        raise HTTPException(502, "PayPal order creation failed")

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "order_id": order_id,
        "user_id": user["id"],
        "amount": float(PRO_PRICE),
        "currency": "USD",
        "plan": "pro_30d",
        "status": "created",
        "created_at": now_iso(),
    })
    return {"url": approval_url, "order_id": order_id}


@api_router.post("/billing/create-order")
async def billing_create_order(user=Depends(require_user)):
    """Create a PayPal order and return just the order_id (for JS SDK)."""
    token = await _paypal_get_token()

    async with httpx.AsyncClient() as client2:
        resp = await client2.post(
            f"{PAYPAL_API_BASE}/v2/checkout/orders",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json={
                "intent": "CAPTURE",
                "purchase_units": [{
                    "amount": {"currency_code": "USD", "value": f"{PRO_PRICE:.2f}"},
                    "description": "QuitWell Pro · 30 days",
                }],
            },
        )
        data = resp.json()

    order_id = data.get("id")
    if not order_id:
        raise HTTPException(502, "PayPal order creation failed")

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "order_id": order_id,
        "user_id": user["id"],
        "amount": float(PRO_PRICE),
        "currency": "USD",
        "plan": "pro_30d",
        "status": "created",
        "created_at": now_iso(),
    })
    return {"order_id": order_id}


@api_router.post("/billing/capture/{order_id}")
async def billing_capture(order_id: str, user=Depends(require_user)):
    token = await _paypal_get_token()

    async with httpx.AsyncClient() as client2:
        resp = await client2.post(
            f"{PAYPAL_API_BASE}/v2/checkout/orders/{order_id}/capture",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
        data = resp.json()

    status = data.get("status")
    if status != "COMPLETED":
        raise HTTPException(400, f"Payment not completed: {status}")

    pro_until = await _extend_pro(user["id"])
    await db.payment_transactions.update_one(
        {"order_id": order_id},
        {"$set": {"status": "completed", "captured_at": now_iso(), "granted_until": pro_until}},
    )
    return {"ok": True, "pro_until": pro_until}


# --- Steps tracking ---
class StepIn(BaseModel):
    date: str  # YYYY-MM-DD
    count: int = Field(ge=0, le=200000)
    goal: int = Field(ge=1000, le=50000, default=8000)


@api_router.post("/steps")
async def upsert_steps(payload: StepIn, owner=Depends(get_owner)):
    existing = await db.steps.find_one(
        {"owner_id": owner["id"], "date": payload.date}, {"_id": 0}
    )
    already_awarded = bool(existing and existing.get("goal_awarded"))
    award_now = (
        not already_awarded
        and payload.count >= payload.goal
        and not owner["is_guest"]
    )
    await db.steps.update_one(
        {"owner_id": owner["id"], "date": payload.date},
        {
            "$set": {
                "owner_id": owner["id"],
                "date": payload.date,
                "count": payload.count,
                "goal": payload.goal,
                "goal_awarded": already_awarded or award_now,
                "updated_at": now_iso(),
            }
        },
        upsert=True,
    )
    awarded = 0
    if award_now:
        awarded = 25
        await _award_points(
            owner, awarded, "step_goal_hit",
            {"date": payload.date, "count": payload.count, "goal": payload.goal},
        )
    return {
        "ok": True,
        "date": payload.date,
        "count": payload.count,
        "goal": payload.goal,
        "awarded_points": awarded,
        "already_awarded_today": already_awarded,
    }


@api_router.get("/steps")
async def list_steps(days: int = 14, owner=Depends(get_owner)):
    today = datetime.now(timezone.utc).date()
    cutoff = (today - timedelta(days=days - 1)).isoformat()
    rows = await db.steps.find(
        {"owner_id": owner["id"], "date": {"$gte": cutoff}},
        {"_id": 0},
    ).sort("date", 1).to_list(60)
    return rows


@api_router.post("/addictions/{aid}/check-milestones")
async def check_addiction_milestones(aid: str, owner=Depends(get_owner)):
    """Lazy backfill — claim any missed streak milestones for this addiction."""
    addiction = await db.addictions.find_one({"id": aid, "owner_id": owner["id"]}, {"_id": 0})
    if not addiction:
        raise HTTPException(404, "Not found")
    awarded = await _check_streak_milestones(owner, addiction)
    return {"awarded_days": awarded, "points_each": 100}


# --- Points / Ranks / Leaderboard ---
@api_router.get("/me/rank")
async def me_rank(user=Depends(require_user)):
    pts = int(user.get("bonus_points", 0))
    rk = rank_progress(pts)
    # find leaderboard position among all users
    higher = await db.users.count_documents({"bonus_points": {"$gt": pts}})
    return {**rk, "position": higher + 1}


@api_router.get("/me/points-history")
async def me_points_history(limit: int = 30, user=Depends(require_user)):
    rows = await db.points_events.find(
        {"user_id": user["id"]}, {"_id": 0}
    ).sort("created_at", -1).limit(min(max(limit, 1), 200)).to_list(200)
    return rows


@api_router.get("/leaderboard")
async def leaderboard(limit: int = 50, period: str = "all", rank: Optional[str] = None):
    """Top users by points. period: all|week|month. rank: optional rank-tier filter."""
    limit = min(max(limit, 1), 200)
    if period not in ("all", "week", "month"):
        raise HTTPException(400, "period must be all|week|month")
    valid_ranks = {r["key"] for r in RANKS}
    if rank and rank not in valid_ranks:
        raise HTTPException(400, f"unknown rank: {rank}")

    # Build (user_doc, points_for_period) pairs
    scored: list[tuple[dict, int]] = []
    if period == "all":
        rows = await db.users.find(
            {},
            {"_id": 0, "id": 1, "name": 1, "bonus_points": 1},
        ).sort("bonus_points", -1).limit(500).to_list(500)
        scored = [(u, int(u.get("bonus_points", 0))) for u in rows]
    else:
        days = 7 if period == "week" else 30
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        pipeline = [
            {"$match": {"created_at": {"$gte": cutoff}}},
            {"$group": {"_id": "$user_id", "points": {"$sum": "$delta"}}},
            {"$sort": {"points": -1}},
            {"$limit": 500},
        ]
        agg = await db.points_events.aggregate(pipeline).to_list(500)
        user_ids = [a["_id"] for a in agg]
        users_by_id: dict[str, dict] = {}
        if user_ids:
            users = await db.users.find(
                {"id": {"$in": user_ids}},
                {"_id": 0, "id": 1, "name": 1, "bonus_points": 1},
            ).to_list(500)
            users_by_id = {u["id"]: u for u in users}
        scored = [
            (users_by_id[a["_id"]], int(a["points"]))
            for a in agg if a["_id"] in users_by_id
        ]

    out: list[dict] = []
    # Fetch privacy prefs for all candidate user_ids in one query
    candidate_ids = [u["id"] for u, _ in scored]
    privacy_map: dict[str, bool] = {}
    if candidate_ids:
        prefs = await db.user_settings.find(
            {"user_id": {"$in": candidate_ids}},
            {"_id": 0, "user_id": 1, "display_name_private": 1},
        ).to_list(1000)
        privacy_map = {p["user_id"]: bool(p.get("display_name_private")) for p in prefs}
    for u, pts in scored:
        lifetime = int(u.get("bonus_points", 0))
        rk = rank_for_points(lifetime)
        if rank and rk["key"] != rank:
            continue
        is_private = privacy_map.get(u["id"], False)
        if is_private:
            display = "Anonymous"
        else:
            display = (u.get("name") or "Anonymous").split(" ")[0]
        out.append({
            "user_id": u["id"],
            "display_name": display,
            "is_anonymous": is_private,
            "points": pts,
            "lifetime_points": lifetime,
            "rank_key": rk["key"],
            "rank_label": rk["label"],
            "rank_label_full": rk["label_full"],
            "rank_division": rk["division"],
            "rank_color": rk["color"],
        })
        if len(out) >= limit:
            break
    for i, r in enumerate(out):
        r["position"] = i + 1
    return out


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve media uploads
app.mount("/media", StaticFiles(directory=str(MEDIA_DIR)), name="media")

# Serve frontend build — static files + SPA catch-all
FRONTEND_BUILD = ROOT_DIR.parent / 'frontend' / 'build'
if FRONTEND_BUILD.exists():
    app.mount("/static", StaticFiles(directory=str(FRONTEND_BUILD / 'static')), name="static")
    INDEX_HTML = FRONTEND_BUILD / 'index.html'

    @app.api_route("/{path:path}", methods=["GET"])
    async def frontend_spa(path: str):
        if path.startswith("api/") or path.startswith("media/") or path.startswith("static/"):
            raise HTTPException(404, "Not Found")
        return FileResponse(str(INDEX_HTML))
else:
    logging.warning("Frontend build not found at %s", FRONTEND_BUILD)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
