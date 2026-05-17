"""QuitWell iteration-6 backend pytest — Points / Ranks / Leaderboard.

Covers:
  - Signup bonus_points=50
  - GET /api/me/rank progress for an Iron user
  - Check-in clean (+10) / slip (-15) point awards with audit row
  - Craving resisted (+5) / caved (-10) point awards
  - Guests do NOT earn points (no points_events row, no user $inc)
  - Step goal: first hit gives +25 and already_awarded_today=false
  - Step goal: re-post same date is idempotent (awarded_points=0,
    already_awarded_today=true, bonus_points unchanged)
  - Step goal: below-goal then above-goal SAME day → +25 (idempotent-on-first-success)
  - Guest steps above goal → 0 awarded, no points_events
  - GET /api/leaderboard sort + limit (default 50, max 200)
  - GET /api/me/points-history newest-first, default 30, max 200
  - Rank boundaries (8 ranks) via direct mongo updates
  - Idempotency of _award_points (exactly one row per call, atomic $inc)
"""
import os
import uuid
import asyncio
from datetime import datetime, timezone, timedelta

import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient


# --- BASE_URL: prefer REACT_APP_BACKEND_URL from frontend/.env ---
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


def _register(session, name="Iter6 User"):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": name
    })
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "password": "secret123",
            "token": d["token"], "user": d["user"]}


def _get_user(uid: str) -> dict:
    async def _q():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].users.find_one({"id": uid}, {"_id": 0})
        finally:
            client.close()
    return _run(_q())


def _set_user_points(uid: str, pts: int) -> None:
    async def _u():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            await client[DB_NAME].users.update_one(
                {"id": uid}, {"$set": {"bonus_points": int(pts)}}
            )
        finally:
            client.close()
    _run(_u())


def _count_points_events(uid: str, reason: str = None) -> int:
    async def _c():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            q = {"user_id": uid}
            if reason:
                q["reason"] = reason
            return await client[DB_NAME].points_events.count_documents(q)
        finally:
            client.close()
    return _run(_c())


def _latest_event(uid: str) -> dict:
    async def _q():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].points_events.find_one(
                {"user_id": uid}, {"_id": 0}, sort=[("created_at", -1)]
            )
        finally:
            client.close()
    return _run(_q())


# ============== (1) Signup bonus = 50 ==============
def test_signup_bonus_points_is_50(session):
    u = _register(session)
    db_user = _get_user(u["user"]["id"])
    assert db_user is not None
    assert db_user.get("bonus_points") == 50, db_user


# ============== (2) GET /api/me/rank for Iron user (50 pts) ==============
def test_me_rank_iron_user_progress(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    r = session.get(f"{API}/me/rank", headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    for k in ("key", "label", "color", "points", "position",
              "next", "to_next", "progress_pct"):
        assert k in d, f"Missing {k} in {d}"
    assert d["key"] == "iron"
    assert d["label"] == "Iron"
    assert d["points"] == 50
    assert d["to_next"] == 50  # 100 - 50
    # progress_pct ~ 50 (allow 49-51 for off-by-one rounding)
    assert 49 <= d["progress_pct"] <= 51, d
    assert d["next"]["key"] == "bronze"
    assert d["next"]["at_points"] == 100
    assert isinstance(d["position"], int) and d["position"] >= 1


# ============== (3) Check-in clean (+10) ==============
def test_checkin_clean_awards_plus_10(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    before = _get_user(uid)["bonus_points"]
    events_before = _count_points_events(uid)

    r = session.post(f"{API}/checkins", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "mood": 4, "stayed_clean": True, "note": "ok"
    })
    assert r.status_code == 200, r.text

    after = _get_user(uid)["bonus_points"]
    assert after == before + 10, (before, after)
    assert _count_points_events(uid) == events_before + 1
    ev = _latest_event(uid)
    assert ev["reason"] == "checkin_clean"
    assert ev["delta"] == 10
    assert ev["balance_after"] == after


# ============== (4) Check-in slip (-15) ==============
def test_checkin_slip_deducts_15(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    before = _get_user(uid)["bonus_points"]
    r = session.post(f"{API}/checkins", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "mood": 2, "stayed_clean": False, "note": ""
    })
    assert r.status_code == 200, r.text
    after = _get_user(uid)["bonus_points"]
    assert after == before - 15
    ev = _latest_event(uid)
    assert ev["reason"] == "checkin_slip"
    assert ev["delta"] == -15


# ============== (5) Craving resisted (+5) / caved (-10) ==============
def test_craving_resisted_awards_plus_5(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    before = _get_user(uid)["bonus_points"]
    r = session.post(f"{API}/cravings", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "intensity": 5, "trigger": "stress",
        "coped_with": "walk", "resisted": True
    })
    assert r.status_code == 200, r.text
    after = _get_user(uid)["bonus_points"]
    assert after == before + 5
    ev = _latest_event(uid)
    assert ev["reason"] == "craving_resisted"
    assert ev["delta"] == 5


def test_craving_caved_deducts_10(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    before = _get_user(uid)["bonus_points"]
    r = session.post(f"{API}/cravings", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "intensity": 8, "trigger": "party",
        "coped_with": "", "resisted": False
    })
    assert r.status_code == 200, r.text
    after = _get_user(uid)["bonus_points"]
    assert after == before - 10
    ev = _latest_event(uid)
    assert ev["reason"] == "craving_caved"
    assert ev["delta"] == -10


# ============== (6) Guests do NOT earn points ==============
def test_guest_checkin_and_craving_do_not_earn_points(session):
    gid = f"GUEST-{uuid.uuid4()}"
    h = {"X-Guest-Id": gid}

    # Count events globally before vs after — guest must NOT add any row
    async def _all_count():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].points_events.count_documents({})
        finally:
            client.close()
    before_all = _run(_all_count())

    r1 = session.post(f"{API}/checkins", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "mood": 4, "stayed_clean": True, "note": ""
    })
    assert r1.status_code == 200, r1.text
    r2 = session.post(f"{API}/cravings", headers=h, json={
        "addiction_id": str(uuid.uuid4()),
        "intensity": 3, "trigger": "", "coped_with": "", "resisted": True
    })
    assert r2.status_code == 200, r2.text

    after_all = _run(_all_count())
    assert after_all == before_all, "Guest must not insert points_events rows"

    # And guest cannot resolve to a user row, so no user $inc — verify by ensuring
    # there is no row with user_id == gid
    assert _count_points_events(gid) == 0


# ============== (7) Step goal first hit → +25 ==============
def test_steps_above_goal_first_time_awards_25(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    before = _get_user(uid)["bonus_points"]
    date = "2026-03-01"
    r = session.post(f"{API}/steps", headers=h,
                     json={"date": date, "count": 9000, "goal": 8000})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["awarded_points"] == 25, d
    assert d["already_awarded_today"] is False, d
    after = _get_user(uid)["bonus_points"]
    assert after == before + 25
    ev = _latest_event(uid)
    assert ev["reason"] == "step_goal_hit"
    assert ev["delta"] == 25


# ============== (8) Step goal re-post same date is idempotent ==============
def test_steps_repost_same_date_does_not_double_award(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    date = "2026-03-02"

    r1 = session.post(f"{API}/steps", headers=h,
                      json={"date": date, "count": 9000, "goal": 8000})
    assert r1.status_code == 200
    assert r1.json()["awarded_points"] == 25
    pts_after_first = _get_user(uid)["bonus_points"]

    r2 = session.post(f"{API}/steps", headers=h,
                      json={"date": date, "count": 10000, "goal": 8000})
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["awarded_points"] == 0, d2
    assert d2["already_awarded_today"] is True, d2
    pts_after_second = _get_user(uid)["bonus_points"]
    assert pts_after_second == pts_after_first, "bonus_points must not change"


# ============== (9) Below-goal then above-goal SAME day → +25 ==============
def test_steps_below_then_above_goal_same_day_awards_once(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    date = "2026-03-03"

    r1 = session.post(f"{API}/steps", headers=h,
                      json={"date": date, "count": 4000, "goal": 8000})
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["awarded_points"] == 0
    assert d1["already_awarded_today"] is False
    pts1 = _get_user(uid)["bonus_points"]

    r2 = session.post(f"{API}/steps", headers=h,
                      json={"date": date, "count": 9000, "goal": 8000})
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["awarded_points"] == 25, d2
    # already_awarded_today reflects state BEFORE this call's award
    assert d2["already_awarded_today"] is False, d2
    pts2 = _get_user(uid)["bonus_points"]
    assert pts2 == pts1 + 25


# ============== (10) Guest steps above goal → no points ==============
def test_guest_steps_above_goal_awards_zero(session):
    gid = f"GUEST-{uuid.uuid4()}"
    h = {"X-Guest-Id": gid}

    async def _gc():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].points_events.count_documents({})
        finally:
            client.close()
    before = _run(_gc())

    r = session.post(f"{API}/steps", headers=h,
                     json={"date": "2026-03-04", "count": 12000, "goal": 8000})
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["awarded_points"] == 0, d
    # already_awarded_today should be False (no prior row)
    assert d["already_awarded_today"] is False, d

    after = _run(_gc())
    assert after == before, "Guest must not insert points_events"


# ============== (11) GET /api/leaderboard ==============
def test_leaderboard_returns_sorted_capped(session):
    # Boost one user above ANY existing user (handles leftover state from prior runs)
    async def _top():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            doc = await client[DB_NAME].users.find_one(
                {}, {"_id": 0, "bonus_points": 1},
                sort=[("bonus_points", -1)],
            )
            return int((doc or {}).get("bonus_points") or 0)
        finally:
            client.close()
    current_top = _run(_top())
    target = max(12345, current_top + 1000)
    u = _register(session, "Top Player")
    _set_user_points(u["user"]["id"], target)

    r = session.get(f"{API}/leaderboard")
    assert r.status_code == 200, r.text
    rows = r.json()
    assert isinstance(rows, list)
    assert len(rows) <= 50
    if rows:
        # Required fields
        for k in ("position", "user_id", "display_name", "points",
                  "rank_key", "rank_label", "rank_color"):
            assert k in rows[0], f"Missing {k} in {rows[0]}"
        # Sorted DESC by points
        pts_list = [r["points"] for r in rows]
        assert pts_list == sorted(pts_list, reverse=True), pts_list
        # Position is 1-indexed monotonic
        assert rows[0]["position"] == 1
        # Our top player should be #1 (highest)
        assert rows[0]["user_id"] == u["user"]["id"]
        assert rows[0]["rank_key"] == "challenger"

    # Custom limit
    r3 = session.get(f"{API}/leaderboard?limit=3")
    assert r3.status_code == 200
    assert len(r3.json()) <= 3

    # Cap at 200
    r200 = session.get(f"{API}/leaderboard?limit=999")
    assert r200.status_code == 200
    assert len(r200.json()) <= 200


# ============== (12) GET /api/me/points-history ==============
def test_me_points_history_newest_first_and_limits(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}

    # Generate some events
    for i in range(3):
        rr = session.post(f"{API}/checkins", headers=h, json={
            "addiction_id": str(uuid.uuid4()),
            "mood": 4, "stayed_clean": True, "note": f"e{i}"
        })
        assert rr.status_code == 200

    r = session.get(f"{API}/me/points-history", headers=h)
    assert r.status_code == 200, r.text
    rows = r.json()
    assert isinstance(rows, list) and len(rows) >= 3
    # Each event shape
    for ev in rows:
        for k in ("id", "delta", "reason", "meta", "balance_after", "created_at"):
            assert k in ev, f"Missing {k} in {ev}"
    # newest-first
    times = [e["created_at"] for e in rows]
    assert times == sorted(times, reverse=True), times

    # default limit 30 → up to 30
    assert len(rows) <= 30

    # custom limit max 200
    r2 = session.get(f"{API}/me/points-history?limit=500", headers=h)
    assert r2.status_code == 200
    assert len(r2.json()) <= 200

    # tiny limit
    r3 = session.get(f"{API}/me/points-history?limit=2", headers=h)
    assert r3.status_code == 200
    assert len(r3.json()) <= 2


# ============== (13) Rank boundaries (8 ranks) ==============
@pytest.mark.parametrize("pts,key,label", [
    (50, "iron", "Iron"),
    (100, "bronze", "Bronze"),
    (250, "silver", "Silver"),
    (500, "gold", "Gold"),
    (1000, "platinum", "Platinum"),
    (2000, "diamond", "Diamond"),
    (4000, "master", "Master"),
    (8000, "challenger", "Challenger"),
])
def test_rank_boundaries(session, pts, key, label):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}
    _set_user_points(uid, pts)
    r = session.get(f"{API}/me/rank", headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["key"] == key, d
    assert d["label"] == label, d
    assert d["points"] == pts
    if key == "challenger":
        assert d["next"] is None
        assert d["to_next"] == 0
        assert d["progress_pct"] == 100


# ============== (14) Idempotency: exactly one event per _award_points call ==============
def test_award_points_writes_exactly_one_row_per_call(session):
    u = _register(session)
    uid = u["user"]["id"]
    h = {"Authorization": f"Bearer {u['token']}"}

    before_count = _count_points_events(uid)
    before_pts = _get_user(uid)["bonus_points"]

    # 5 successive check-ins (clean) → exactly 5 events, +50 pts
    for i in range(5):
        rr = session.post(f"{API}/checkins", headers=h, json={
            "addiction_id": str(uuid.uuid4()),
            "mood": 4, "stayed_clean": True, "note": ""
        })
        assert rr.status_code == 200

    after_count = _count_points_events(uid)
    after_pts = _get_user(uid)["bonus_points"]

    assert after_count == before_count + 5, (before_count, after_count)
    assert after_pts == before_pts + 50, (before_pts, after_pts)
