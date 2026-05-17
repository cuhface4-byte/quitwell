"""QuitWell iteration-7 backend pytest — Streak milestone bonuses + Leaderboard period/rank filters.

Covers:
  - Check-in on an 8-day-old addiction → +100 streak_milestone_7d, db row in streak_milestones
  - Idempotency: repeat check-in / call backfill → no duplicate 7d milestone
  - Backfill via POST /api/addictions/{aid}/check-milestones with quit_date=100d ago
      → awards 7d & 30d (if not yet awarded), 90/365 not awarded
  - Subsequent backfill call returns awarded_days=[]
  - Guests do NOT earn milestones (no points_events, no streak_milestones rows)
  - GET /api/leaderboard?period=week / month windowed sums (NOT lifetime)
  - GET /api/leaderboard?period=invalid → 400
  - GET /api/leaderboard?rank=silver → only silver-tier users
  - GET /api/leaderboard?rank=bogus → 400
  - Combination period=week & rank=bronze
  - User with negative net points in window still appears in period=week
"""
import os
import uuid
import asyncio
from datetime import datetime, timezone, timedelta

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


def _register(session, name="Iter7 User"):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": name
    })
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "token": d["token"], "user": d["user"]}


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _create_addiction(session, token, name="Coffee", category="other", days_ago=8):
    quit_dt = datetime.now(timezone.utc) - timedelta(days=days_ago)
    r = session.post(f"{API}/addictions", json={
        "name": name, "category": category,
        "quit_date": quit_dt.isoformat(),
    }, headers=_auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def _set_quit_date(aid, days_ago):
    quit_dt = (datetime.now(timezone.utc) - timedelta(days=days_ago)).isoformat()
    async def _u():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            await c[DB_NAME].addictions.update_one(
                {"id": aid}, {"$set": {"quit_date": quit_dt}}
            )
        finally:
            c.close()
    _run(_u())


def _set_user_points(uid, pts):
    async def _u():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            await c[DB_NAME].users.update_one(
                {"id": uid}, {"$set": {"bonus_points": int(pts)}}
            )
        finally:
            c.close()
    _run(_u())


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


def _count_milestones(uid, aid=None, days=None):
    async def _c():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            q = {"user_id": uid}
            if aid:
                q["addiction_id"] = aid
            if days is not None:
                q["days"] = days
            return await c[DB_NAME].streak_milestones.count_documents(q)
        finally:
            c.close()
    return _run(_c())


def _insert_points_event(uid, delta, when):
    """Inject a synthetic points_events row at a specific datetime."""
    async def _i():
        c = AsyncIOMotorClient(MONGO_URL)
        try:
            await c[DB_NAME].points_events.insert_one({
                "id": str(uuid.uuid4()),
                "user_id": uid,
                "delta": int(delta),
                "reason": "test_inject",
                "meta": {},
                "balance_after": 0,
                "created_at": when,
            })
        finally:
            c.close()
    _run(_i())


# =================== (1) 8-day-old addiction → +100 milestone_7d ===================
def test_checkin_awards_7d_milestone(session):
    u = _register(session)
    add = _create_addiction(session, u["token"], days_ago=8)

    before_total = _count_points_events(u["user"]["id"])

    r = session.post(f"{API}/checkins", json={
        "addiction_id": add["id"], "mood": 4, "stayed_clean": True, "note": ""
    }, headers=_auth(u["token"]))
    assert r.status_code == 200, r.text

    # points_events should now have +10 checkin_clean AND +100 streak_milestone_7d
    assert _count_points_events(u["user"]["id"], "checkin_clean") == 1
    assert _count_points_events(u["user"]["id"], "streak_milestone_7d") == 1
    # streak_milestones row exists
    assert _count_milestones(u["user"]["id"], add["id"], 7) == 1
    # No higher milestones (days_clean=8 < 30)
    assert _count_milestones(u["user"]["id"], add["id"], 30) == 0


# =================== (2) Idempotent: repeat check-in / backfill ===================
def test_repeat_does_not_double_award_7d(session):
    u = _register(session)
    add = _create_addiction(session, u["token"], days_ago=8)

    # First check-in awards 7d
    r1 = session.post(f"{API}/checkins", json={
        "addiction_id": add["id"], "mood": 4, "stayed_clean": True
    }, headers=_auth(u["token"]))
    assert r1.status_code == 200

    # Repeat check-in
    r2 = session.post(f"{API}/checkins", json={
        "addiction_id": add["id"], "mood": 4, "stayed_clean": True
    }, headers=_auth(u["token"]))
    assert r2.status_code == 200

    # Backfill endpoint
    r3 = session.post(f"{API}/addictions/{add['id']}/check-milestones", headers=_auth(u["token"]))
    assert r3.status_code == 200, r3.text
    assert r3.json() == {"awarded_days": [], "points_each": 100}

    # Still exactly 1 milestone row for 7d, and no 30/90/365
    assert _count_points_events(u["user"]["id"], "streak_milestone_7d") == 1
    assert _count_milestones(u["user"]["id"], add["id"], 7) == 1
    assert _count_milestones(u["user"]["id"], add["id"], 30) == 0
    assert _count_milestones(u["user"]["id"], add["id"], 90) == 0


# =================== (3) Backfill 100-days → 7d + 30d ===================
def test_backfill_awards_missed_milestones(session):
    u = _register(session)
    # Start with a fresh quit_date (e.g. 1 day ago — no milestones)
    add = _create_addiction(session, u["token"], days_ago=1)
    # Now backdate it to 100 days ago via mongo
    _set_quit_date(add["id"], 100)

    r = session.post(f"{API}/addictions/{add['id']}/check-milestones",
                     headers=_auth(u["token"]))
    assert r.status_code == 200, r.text
    body = r.json()
    awarded = body["awarded_days"]
    assert body["points_each"] == 100
    # Both 7 and 30 should be awarded (90 not yet at 100<90? wait 100>=90)
    # Actually 100 >= 7, 30, 90 — so 7, 30, 90 should ALL be awarded
    assert set(awarded) == {7, 30, 90}, awarded

    # Verify points_events rows
    assert _count_points_events(u["user"]["id"], "streak_milestone_7d") == 1
    assert _count_points_events(u["user"]["id"], "streak_milestone_30d") == 1
    assert _count_points_events(u["user"]["id"], "streak_milestone_90d") == 1
    assert _count_points_events(u["user"]["id"], "streak_milestone_365d") == 0
    # streak_milestones rows
    assert _count_milestones(u["user"]["id"], add["id"], 7) == 1
    assert _count_milestones(u["user"]["id"], add["id"], 30) == 1
    assert _count_milestones(u["user"]["id"], add["id"], 90) == 1

    # Subsequent call returns empty
    r2 = session.post(f"{API}/addictions/{add['id']}/check-milestones",
                      headers=_auth(u["token"]))
    assert r2.status_code == 200
    assert r2.json()["awarded_days"] == []


# =================== (4) Guests cannot earn milestones ===================
def test_guests_do_not_earn_milestones(session):
    gid = f"GUEST-{uuid.uuid4()}"
    headers = {"X-Guest-Id": gid, "Content-Type": "application/json"}
    quit_dt = (datetime.now(timezone.utc) - timedelta(days=100)).isoformat()
    ra = requests.post(f"{API}/addictions", json={
        "name": "GuestStreak", "category": "other", "quit_date": quit_dt
    }, headers=headers)
    assert ra.status_code == 200, ra.text
    add = ra.json()
    guest_owner_id = f"guest:{gid}"

    # check-in
    rc = requests.post(f"{API}/checkins", json={
        "addiction_id": add["id"], "mood": 4, "stayed_clean": True
    }, headers=headers)
    assert rc.status_code == 200

    # backfill endpoint
    rb = requests.post(f"{API}/addictions/{add['id']}/check-milestones", headers=headers)
    assert rb.status_code == 200
    assert rb.json()["awarded_days"] == []

    # No points_events for guest owner id and no streak_milestones either
    assert _count_points_events(guest_owner_id) == 0
    assert _count_milestones(guest_owner_id) == 0


# =================== (5) /api/leaderboard?period=week ===================
def test_leaderboard_period_week_windowed_sum(session):
    u = _register(session)
    uid = u["user"]["id"]

    # Inject points within last 7 days and outside (>10d ago)
    now = datetime.now(timezone.utc)
    _insert_points_event(uid, 80, now - timedelta(days=1))
    _insert_points_event(uid, 40, now - timedelta(days=3))
    _insert_points_event(uid, 9999, now - timedelta(days=20))  # outside week

    r = session.get(f"{API}/leaderboard?period=week&limit=200")
    assert r.status_code == 200, r.text
    rows = r.json()
    me = next((x for x in rows if x["user_id"] == uid), None)
    assert me is not None, "user not in week leaderboard"
    # Expected window sum >= 120 (50 signup is OUTSIDE points_events? signup grants
    # bonus_points but no points_events row in register flow → so only injected count)
    assert me["points"] == 120, me
    # lifetime_points may be 50 (signup) since no $inc was applied to user when we injected directly
    assert me["lifetime_points"] == 50
    # rank fields present
    for k in ("position", "user_id", "display_name", "points",
              "lifetime_points", "rank_key", "rank_label", "rank_color"):
        assert k in me


def test_leaderboard_period_month_window(session):
    u = _register(session)
    uid = u["user"]["id"]
    now = datetime.now(timezone.utc)
    _insert_points_event(uid, 200, now - timedelta(days=10))   # in month, out of week
    _insert_points_event(uid, 50, now - timedelta(days=40))    # outside month

    r = session.get(f"{API}/leaderboard?period=month&limit=200")
    assert r.status_code == 200
    me = next((x for x in r.json() if x["user_id"] == uid), None)
    assert me is not None
    assert me["points"] == 200


def test_leaderboard_invalid_period_400(session):
    r = session.get(f"{API}/leaderboard?period=invalid")
    assert r.status_code == 400


# =================== (6) Rank tier filter ===================
def test_leaderboard_rank_silver_filter(session):
    u1 = _register(session)
    u2 = _register(session)
    u3 = _register(session)
    _set_user_points(u1["user"]["id"], 300)   # silver (250-499)
    _set_user_points(u2["user"]["id"], 300)   # silver
    _set_user_points(u3["user"]["id"], 50)    # iron (-..-99? actually 50→iron since <100)

    r = session.get(f"{API}/leaderboard?rank=silver&limit=200")
    assert r.status_code == 200
    rows = r.json()
    ids = {x["user_id"] for x in rows}
    assert u1["user"]["id"] in ids
    assert u2["user"]["id"] in ids
    assert u3["user"]["id"] not in ids
    for x in rows:
        assert x["rank_key"] == "silver", x


def test_leaderboard_invalid_rank_400(session):
    r = session.get(f"{API}/leaderboard?rank=bogus")
    assert r.status_code == 400


# =================== (7) Combination period=week & rank=bronze ===================
def test_leaderboard_period_week_and_rank_bronze(session):
    u = _register(session)
    uid = u["user"]["id"]
    _set_user_points(uid, 150)  # bronze (100-249)
    now = datetime.now(timezone.utc)
    _insert_points_event(uid, 75, now - timedelta(days=2))

    r = session.get(f"{API}/leaderboard?period=week&rank=bronze&limit=200")
    assert r.status_code == 200
    rows = r.json()
    me = next((x for x in rows if x["user_id"] == uid), None)
    assert me is not None, "bronze-tier user with recent points missing"
    assert me["rank_key"] == "bronze"
    assert me["points"] == 75
    # Every row must be bronze
    for x in rows:
        assert x["rank_key"] == "bronze"


# =================== (8) Negative net week points still appear ===================
def test_leaderboard_week_allows_negative_user(session):
    u = _register(session)
    uid = u["user"]["id"]
    now = datetime.now(timezone.utc)
    # Net week = -50
    _insert_points_event(uid, 10, now - timedelta(days=1))
    _insert_points_event(uid, -60, now - timedelta(days=2))

    r = session.get(f"{API}/leaderboard?period=week&limit=200")
    assert r.status_code == 200
    rows = r.json()
    me = next((x for x in rows if x["user_id"] == uid), None)
    assert me is not None, "negative-net user dropped from week leaderboard"
    assert me["points"] == -50
