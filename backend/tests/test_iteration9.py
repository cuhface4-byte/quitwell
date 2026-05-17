"""QuitWell iteration-9 backend pytest — Settings, Account mgmt, Export, Missed-checkin penalty, Leaderboard privacy.

Covers:
  - POST /api/auth/register returns token+user
  - GET /api/me/settings defaults for fresh user
  - PUT /api/me/settings persists and GET returns updated values
  - POST /api/auth/change-password: rejects wrong old, rejects short new, accepts valid; old pw fails subsequent login
  - GET /api/me/export returns expected shape
  - POST /api/auth/delete-account: rejects wrong pw, succeeds w/ correct pw, token invalid after, data wiped
  - Missed check-in penalty via /auth/me after backdating last_penalty_eval_date (5d→100pts; 14d→cap 7×20=140pts)
  - Penalty creates points_events with reason='missed_checkin_penalty'
  - Idempotent: second /auth/me call deducts nothing more
  - No addiction → no penalty applied
  - Leaderboard privacy: display_name_private=true → 'Anonymous', is_anonymous=true
"""
import os
import uuid
import asyncio
from datetime import datetime, timezone, timedelta, date

import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient


# --- BASE_URL ---
BASE_URL = ""
try:
    with open('/app/frontend/.env') as f:
        for line in f:
            if line.startswith('REACT_APP_BACKEND_URL'):
                BASE_URL = line.split('=', 1)[1].strip().strip('"').rstrip('/')
                break
except Exception:
    pass
if not BASE_URL:
    BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
API = f"{BASE_URL}/api"

MONGO_URL = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
DB_NAME = os.environ.get('DB_NAME', 'test_database')


def uniq_email():
    return f"test_{uuid.uuid4().hex[:8]}@quitwelltest.io"


def _run(coro):
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _register(session, name="Iter9 User"):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": name
    })
    assert r.status_code == 200, r.text
    d = r.json()
    assert "token" in d and isinstance(d["token"], str) and len(d["token"]) > 20
    assert d["user"]["email"] == email
    return {"email": email, "token": d["token"], "user": d["user"]}


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _create_addiction(session, token, days_ago=10):
    quit_dt = datetime.now(timezone.utc) - timedelta(days=days_ago)
    r = session.post(f"{API}/addictions", json={
        "name": "Coffee", "category": "other",
        "quit_date": quit_dt.isoformat(),
    }, headers=_auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def _backdate_penalty(uid, days_ago):
    """Set last_penalty_eval_date to N days ago to force penalty on next /auth/me."""
    d = (date.today() - timedelta(days=days_ago)).isoformat()
    async def _u():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            await c[DB_NAME].users.update_one(
                {"id": uid}, {"$set": {"last_penalty_eval_date": d}}
            )
        finally:
            c.close()
    _run(_u())


def _get_user_doc(uid):
    async def _g():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            return await c[DB_NAME].users.find_one({"id": uid}, {"_id": 0})
        finally:
            c.close()
    return _run(_g())


def _count_points_events(uid, reason=None):
    async def _c():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            q = {"user_id": uid}
            if reason:
                q["reason"] = reason
            return await c[DB_NAME].points_events.count_documents(q)
        finally:
            c.close()
    return _run(_c())


def _count(collection, query):
    async def _c():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            return await c[DB_NAME][collection].count_documents(query)
        finally:
            c.close()
    return _run(_c())


# ---------------- Tests ----------------

# Auth register basic
def test_register_returns_token_and_user(session):
    u = _register(session)
    assert u["user"]["bonus_points"] == 50  # signup bonus


# Settings defaults
def test_settings_defaults_for_fresh_user(session):
    u = _register(session)
    r = session.get(f"{API}/me/settings", headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["display_name_private"] is False
    assert d["sfx_enabled"] is True
    assert d["music_enabled"] is False
    assert d["sfx_volume"] == 0.7
    assert d["music_volume"] == 0.4
    assert d["master_volume"] == 0.7
    assert d["music_track"] == "lofi"


# Settings persists
def test_settings_put_persists(session):
    u = _register(session)
    payload = {
        "display_name_private": True,
        "sfx_enabled": False,
        "music_enabled": True,
        "sfx_volume": 0.3,
        "music_volume": 0.9,
        "master_volume": 0.5,
        "music_track": "rain",
    }
    r = session.put(f"{API}/me/settings", json=payload, headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    # GET back
    r2 = session.get(f"{API}/me/settings", headers=_auth(u["token"]))
    assert r2.status_code == 200
    d = r2.json()
    for k, v in payload.items():
        assert d[k] == v, f"{k}: got {d[k]} != {v}"


# Settings volume bounds
def test_settings_rejects_out_of_range_volume(session):
    u = _register(session)
    r = session.put(f"{API}/me/settings", json={
        "display_name_private": False, "sfx_enabled": True, "music_enabled": False,
        "sfx_volume": 1.5, "music_volume": 0.4, "master_volume": 0.7, "music_track": "lofi"
    }, headers=_auth(u["token"]))
    assert r.status_code == 422


# Change password — wrong old
def test_change_password_wrong_old(session):
    u = _register(session)
    r = session.post(f"{API}/auth/change-password", json={
        "old_password": "WRONG", "new_password": "newpass1"
    }, headers=_auth(u["token"]))
    assert r.status_code == 400


# Change password — too short
def test_change_password_too_short(session):
    u = _register(session)
    r = session.post(f"{API}/auth/change-password", json={
        "old_password": "secret123", "new_password": "abc"
    }, headers=_auth(u["token"]))
    assert r.status_code == 422


# Change password — success & old pw rejected
def test_change_password_success_old_rejected(session):
    u = _register(session)
    r = session.post(f"{API}/auth/change-password", json={
        "old_password": "secret123", "new_password": "newSecret9"
    }, headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    # old password no longer works
    r_old = session.post(f"{API}/auth/login", json={
        "email": u["email"], "password": "secret123"
    })
    assert r_old.status_code == 401
    # new password works
    r_new = session.post(f"{API}/auth/login", json={
        "email": u["email"], "password": "newSecret9"
    })
    assert r_new.status_code == 200


# Export shape
def test_export_shape(session):
    u = _register(session)
    _create_addiction(session, u["token"], days_ago=2)
    r = session.get(f"{API}/me/export", headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    for k in ("exported_at", "user", "addictions", "checkins", "cravings", "steps", "points_events"):
        assert k in d, f"missing key {k}"
    assert d["user"]["email"] == u["email"]
    assert isinstance(d["addictions"], list)
    assert len(d["addictions"]) == 1


# Delete account — wrong pw
def test_delete_wrong_password(session):
    u = _register(session)
    r = session.post(f"{API}/auth/delete-account", json={"password": "WRONG"},
                     headers=_auth(u["token"]))
    assert r.status_code == 400
    # User still exists
    r2 = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r2.status_code == 200


# Delete account — success and data wiped
def test_delete_success_and_data_wiped(session):
    u = _register(session)
    _create_addiction(session, u["token"], days_ago=2)
    # Set privacy + a setting row
    session.put(f"{API}/me/settings", json={
        "display_name_private": True, "sfx_enabled": True, "music_enabled": False,
        "sfx_volume": 0.7, "music_volume": 0.4, "master_volume": 0.7, "music_track": "lofi"
    }, headers=_auth(u["token"]))
    uid = u["user"]["id"]
    # Sanity: counts > 0
    assert _count("addictions", {"owner_id": uid}) >= 1
    assert _count("user_settings", {"user_id": uid}) >= 1

    r = session.post(f"{API}/auth/delete-account", json={"password": "secret123"},
                     headers=_auth(u["token"]))
    assert r.status_code == 200, r.text

    # Token invalid
    r2 = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r2.status_code == 401

    # All data wiped
    assert _count("users", {"id": uid}) == 0
    assert _count("addictions", {"owner_id": uid}) == 0
    assert _count("checkins", {"owner_id": uid}) == 0
    assert _count("cravings", {"owner_id": uid}) == 0
    assert _count("posts", {"owner_id": uid}) == 0
    assert _count("user_settings", {"user_id": uid}) == 0
    assert _count("points_events", {"user_id": uid}) == 0


# Penalty: 5 days missed → 100 points lost, points_events row created
def test_penalty_5_days_missed(session):
    u = _register(session)
    uid = u["user"]["id"]
    _create_addiction(session, u["token"], days_ago=10)
    start_points = _get_user_doc(uid)["bonus_points"]
    # Backdate eval to 6 days ago so 5 missed days are counted (today is grace)
    _backdate_penalty(uid, 6)

    r = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["penalty_days"] == 5, f"penalty_days={d.get('penalty_days')}"
    assert d["penalty_applied"] == 100
    # Verify DB
    after = _get_user_doc(uid)
    assert after["bonus_points"] == start_points - 100
    assert _count_points_events(uid, "missed_checkin_penalty") == 1

    # Idempotency: second call no further deduction
    r2 = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["penalty_applied"] == 0
    assert d2["penalty_days"] == 0
    after2 = _get_user_doc(uid)
    assert after2["bonus_points"] == start_points - 100
    assert _count_points_events(uid, "missed_checkin_penalty") == 1


# Penalty: 14 days missed → capped at 7×20=140
def test_penalty_capped_at_7_days(session):
    u = _register(session)
    uid = u["user"]["id"]
    _create_addiction(session, u["token"], days_ago=20)
    start_points = _get_user_doc(uid)["bonus_points"]
    _backdate_penalty(uid, 15)  # 14 missed days

    r = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["penalty_days"] == 7
    assert d["penalty_applied"] == 140
    after = _get_user_doc(uid)
    assert after["bonus_points"] == start_points - 140


# Penalty: no addiction → no deduction
def test_penalty_skipped_without_addiction(session):
    u = _register(session)
    uid = u["user"]["id"]
    _backdate_penalty(uid, 10)
    start_points = _get_user_doc(uid)["bonus_points"]

    r = session.get(f"{API}/auth/me", headers=_auth(u["token"]))
    assert r.status_code == 200
    d = r.json()
    assert d["penalty_applied"] == 0
    assert d["penalty_days"] == 0
    after = _get_user_doc(uid)
    assert after["bonus_points"] == start_points


def _set_user_points(uid, pts):
    async def _u():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            await c[DB_NAME].users.update_one({"id": uid}, {"$set": {"bonus_points": int(pts)}})
        finally:
            c.close()
    _run(_u())


# Leaderboard privacy: private user → Anonymous, non-private uses first name
def test_leaderboard_privacy(session):
    # User A: private, with huge points so they top the leaderboard
    a = _register(session, name="Alice Anonymous")
    uid_a = a["user"]["id"]
    _set_user_points(uid_a, 999999)
    session.put(f"{API}/me/settings", json={
        "display_name_private": True, "sfx_enabled": True, "music_enabled": False,
        "sfx_volume": 0.7, "music_volume": 0.4, "master_volume": 0.7, "music_track": "lofi"
    }, headers=_auth(a["token"]))

    # User B: non-private with unique first name to find them
    unique_first = f"Bob{uuid.uuid4().hex[:6]}"
    b = _register(session, name=f"{unique_first} Public")
    uid_b = b["user"]["id"]
    _set_user_points(uid_b, 999998)

    r = session.get(f"{API}/leaderboard?period=all&limit=200", headers=_auth(a["token"]))
    assert r.status_code == 200, r.text
    rows = r.json()
    by_uid = {row["user_id"]: row for row in rows}
    assert uid_a in by_uid, "User A missing from leaderboard"
    assert uid_b in by_uid, "User B missing from leaderboard"

    assert by_uid[uid_a]["display_name"] == "Anonymous"
    assert by_uid[uid_a]["is_anonymous"] is True

    assert by_uid[uid_b]["display_name"] == unique_first
    assert by_uid[uid_b].get("is_anonymous") in (False, None)
