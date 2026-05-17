"""QuitWell iteration-5 backend pytest — Pro plan via Stripe one-time,
free-tier gates (3 streaks + 20 coach msgs/hr), steps tracking endpoints,
is_pro/pro_until on UserOut.

Tests:
  1. /auth/me, /auth/login, /auth/register include is_pro+pro_until defaults
  2. /billing/checkout (auth required, returns stripe url + session_id, db row)
  3. /billing/checkout-status owner-scoping (404 for other user)
  4. Free-tier streak gate (4th addiction => 402) for user and guest
  5. Granting Pro lifts the streak gate
  6. Coach rate-limit bypass for Pro vs 429 for non-Pro
  7. /steps POST/GET upsert, default days, guest support, validation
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


def _register(session, name="Iter5 User"):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": name
    })
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "password": "secret123",
            "token": d["token"], "user": d["user"]}


def _grant_pro(user_id: str, days: int = 30):
    async def _g():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            until = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
            await client[DB_NAME].users.update_one(
                {"id": user_id}, {"$set": {"pro_until": until}}
            )
            return until
        finally:
            client.close()
    return _run(_g())


# ============== (1) is_pro / pro_until on UserOut ==============
def test_register_user_has_is_pro_false_and_pro_until_null(session):
    u = _register(session)
    assert u["user"]["is_pro"] is False, u["user"]
    assert u["user"].get("pro_until") in (None, ""), u["user"]


def test_auth_me_includes_is_pro_pro_until(session):
    u = _register(session)
    r = session.get(f"{API}/auth/me",
                    headers={"Authorization": f"Bearer {u['token']}"})
    assert r.status_code == 200, r.text
    d = r.json()
    assert "is_pro" in d and "pro_until" in d, d
    assert d["is_pro"] is False
    assert d["pro_until"] in (None, "")


def test_login_response_includes_is_pro_pro_until(session):
    u = _register(session)
    r = session.post(f"{API}/auth/login", json={
        "email": u["email"], "password": "secret123"
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert "is_pro" in body["user"] and "pro_until" in body["user"]
    assert body["user"]["is_pro"] is False


# ============== (2) /billing/checkout ==============
def test_billing_checkout_requires_auth(session):
    """Guest header alone is not enough — require_user must reject."""
    r = session.post(f"{API}/billing/checkout",
                     headers={"X-Guest-Id": f"GUEST-{uuid.uuid4()}"},
                     json={"origin_url": "https://example.com"})
    assert r.status_code in (401, 403), r.text


def test_billing_checkout_creates_stripe_session(session):
    u = _register(session)
    r = session.post(
        f"{API}/billing/checkout",
        headers={"Authorization": f"Bearer {u['token']}"},
        json={"origin_url": "https://app.example.com"},
        timeout=30,
    )
    assert r.status_code == 200, r.text
    d = r.json()
    assert "url" in d and "session_id" in d
    assert "checkout.stripe.com" in d["url"], d["url"]
    sid = d["session_id"]
    assert isinstance(sid, str) and len(sid) > 5

    # Validate db.payment_transactions row
    async def _row():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].payment_transactions.find_one(
                {"session_id": sid}, {"_id": 0}
            )
        finally:
            client.close()
    row = _run(_row())
    assert row is not None, f"No transaction row for {sid}"
    assert row["user_id"] == u["user"]["id"]
    assert row["payment_status"] == "initiated"
    assert row["status"] == "open"
    assert float(row["amount"]) == 4.99


# ============== (3) /billing/checkout-status owner scoping ==============
def test_billing_status_owner_scoping(session):
    owner = _register(session, "Owner")
    other = _register(session, "Other")
    # owner creates checkout
    r = session.post(
        f"{API}/billing/checkout",
        headers={"Authorization": f"Bearer {owner['token']}"},
        json={"origin_url": "https://app.example.com"},
        timeout=30,
    )
    assert r.status_code == 200, r.text
    sid = r.json()["session_id"]

    # owner can view status
    r_own = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers={"Authorization": f"Bearer {owner['token']}"},
        timeout=30,
    )
    assert r_own.status_code == 200, r_own.text
    d = r_own.json()
    assert "status" in d and "payment_status" in d
    # Unpaid initially => just_granted False
    assert d.get("just_granted") is False
    # amount_total may be None until paid
    assert "amount_total" in d

    # other user cannot
    r_other = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers={"Authorization": f"Bearer {other['token']}"},
        timeout=30,
    )
    assert r_other.status_code == 404, r_other.text


# ============== (4) Free-tier streak gate ==============
def _make_addiction(session, headers, name):
    return session.post(
        f"{API}/addictions",
        headers=headers,
        json={
            "name": name, "category": "nicotine",
            "quit_date": datetime.now(timezone.utc).isoformat(),
            "daily_cost": 5.0, "unit_per_day": 10.0, "notes": "",
        },
    )


def test_free_tier_streak_gate_for_user(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    for i in range(3):
        r = _make_addiction(session, h, f"streak-{i}")
        assert r.status_code == 200, f"#{i} {r.status_code} {r.text}"
    # 4th should be 402
    r4 = _make_addiction(session, h, "streak-4")
    assert r4.status_code == 402, r4.text
    detail = r4.json().get("detail", "")
    assert "Free tier" in detail and "Pro" in detail, detail


def test_free_tier_streak_gate_for_guest(session):
    gid = f"GATE-{uuid.uuid4()}"
    h = {"X-Guest-Id": gid}
    for i in range(3):
        r = _make_addiction(session, h, f"g-{i}")
        assert r.status_code == 200, f"#{i} {r.status_code} {r.text}"
    r4 = _make_addiction(session, h, "g-4")
    assert r4.status_code == 402, r4.text


# ============== (5) Pro lifts the gate ==============
def test_pro_user_can_create_more_than_3_streaks(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    for i in range(3):
        r = _make_addiction(session, h, f"p-{i}")
        assert r.status_code == 200, r.text
    # Grant Pro
    _grant_pro(u["user"]["id"])
    # /auth/me reflects is_pro:true
    me = session.get(f"{API}/auth/me", headers=h)
    assert me.status_code == 200
    assert me.json()["is_pro"] is True
    assert me.json().get("pro_until")
    # 4th now succeeds
    r4 = _make_addiction(session, h, "p-4")
    assert r4.status_code == 200, r4.text


# ============== (6) Coach rate-limit bypass for Pro ==============
def _seed_coach_hits(owner_id: str, n: int = 20):
    async def _s():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            now_dt = datetime.now(timezone.utc)
            docs = [
                {"id": str(uuid.uuid4()), "owner_id": owner_id, "created_at": now_dt}
                for _ in range(n)
            ]
            await client[DB_NAME].coach_hits.insert_many(docs)
            return await client[DB_NAME].coach_hits.count_documents({"owner_id": owner_id})
        finally:
            client.close()
    return _run(_s())


def test_coach_rate_limit_429_for_non_pro(session):
    """Regression: non-Pro user with 20 seeded hits => 429 (NOT 500 — iter4 bug)."""
    u = _register(session)
    owner_id = u["user"]["id"]
    seeded = _seed_coach_hits(owner_id, 20)
    assert seeded >= 20
    r = requests.post(
        f"{API}/coach/chat",
        headers={"Authorization": f"Bearer {u['token']}",
                 "Content-Type": "application/json"},
        json={"message": "should hit 429 for non-pro"},
        timeout=20,
    )
    assert r.status_code == 429, f"Expected 429 got {r.status_code}: {r.text[:300]}"
    detail = r.json().get("detail", "").lower()
    assert "breath" in detail or "pro" in detail or "again" in detail, detail


def test_coach_rate_limit_bypassed_for_pro(session):
    """Pro user with 20 seeded hits should NOT hit 429. Allow 200 or 502
    (LLM unavailable) — anything except 429."""
    u = _register(session)
    owner_id = u["user"]["id"]
    _grant_pro(u["user"]["id"])
    seeded = _seed_coach_hits(owner_id, 20)
    assert seeded >= 20
    r = requests.post(
        f"{API}/coach/chat",
        headers={"Authorization": f"Bearer {u['token']}",
                 "Content-Type": "application/json"},
        json={"message": "hi"},
        timeout=60,
    )
    assert r.status_code != 429, f"Pro user got 429! body={r.text[:300]}"
    # Expect 200 success; allow 502 in case LLM provider blips
    assert r.status_code in (200, 502), f"Unexpected {r.status_code}: {r.text[:300]}"


# ============== (7) Steps endpoints ==============
def test_steps_post_returns_ok_and_upserts(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    date = "2026-02-10"
    r1 = session.post(f"{API}/steps", headers=h, json={"date": date, "count": 5000})
    assert r1.status_code == 200, r1.text
    b1 = r1.json()
    assert b1["ok"] is True and b1["date"] == date and b1["count"] == 5000

    # Re-post same date — upserts, count changes, no duplicate row
    r2 = session.post(f"{API}/steps", headers=h, json={"date": date, "count": 7500})
    assert r2.status_code == 200, r2.text
    assert r2.json()["count"] == 7500

    # Validate single row in db.steps
    async def _cnt():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].steps.count_documents(
                {"owner_id": u["user"]["id"], "date": date}
            )
        finally:
            client.close()
    assert _run(_cnt()) == 1


def test_steps_get_default_days_14_and_custom(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    today = datetime.now(timezone.utc).date()
    # Seed 3 dates within last 14 days
    dates = [(today - timedelta(days=d)).isoformat() for d in [0, 5, 12]]
    for d in dates:
        r = session.post(f"{API}/steps", headers=h, json={"date": d, "count": 1000})
        assert r.status_code == 200

    # default days=14
    r = session.get(f"{API}/steps", headers=h)
    assert r.status_code == 200, r.text
    rows = r.json()
    assert isinstance(rows, list)
    returned_dates = [row["date"] for row in rows]
    # asc-ordered
    assert returned_dates == sorted(returned_dates), returned_dates
    for d in dates:
        assert d in returned_dates, f"{d} missing in {returned_dates}"

    # custom days=30
    r30 = session.get(f"{API}/steps?days=30", headers=h)
    assert r30.status_code == 200
    rows30 = r30.json()
    assert isinstance(rows30, list)
    assert len(rows30) >= len(rows)


def test_steps_work_for_guest(session):
    gid = f"STEPS-{uuid.uuid4()}"
    h = {"X-Guest-Id": gid}
    today = datetime.now(timezone.utc).date().isoformat()
    r = session.post(f"{API}/steps", headers=h, json={"date": today, "count": 3000})
    assert r.status_code == 200, r.text
    r2 = session.get(f"{API}/steps", headers=h)
    assert r2.status_code == 200
    rows = r2.json()
    assert any(row["date"] == today and row["count"] == 3000 for row in rows), rows


def test_steps_validation_negative(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    r = session.post(f"{API}/steps", headers=h,
                     json={"date": "2026-02-10", "count": -5})
    assert r.status_code == 422, r.text


def test_steps_validation_too_large(session):
    u = _register(session)
    h = {"Authorization": f"Bearer {u['token']}"}
    r = session.post(f"{API}/steps", headers=h,
                     json={"date": "2026-02-10", "count": 300000})
    assert r.status_code == 422, r.text


# ============== (8) Billing checkout-status RETEST after fix ==============
def _set_txn_paid(session_id: str):
    """Simulate webhook fired by directly setting payment_status='paid'."""
    async def _u():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            res = await client[DB_NAME].payment_transactions.update_one(
                {"session_id": session_id},
                {"$set": {"payment_status": "paid", "status": "complete"}},
            )
            return res.modified_count
        finally:
            client.close()
    return _run(_u())


def _get_user(user_id: str):
    async def _q():
        client = AsyncIOMotorClient(MONGO_URL)
        try:
            return await client[DB_NAME].users.find_one({"id": user_id}, {"_id": 0})
        finally:
            client.close()
    return _run(_q())


def test_billing_checkout_status_owner_returns_200(session):
    """Owner GET /billing/checkout-status MUST return 200 (not 500)
    even when the Stripe proxy retrieval fails. Should degrade gracefully
    with payment_status='initiated' (or 'stripe_error' field present)."""
    owner = _register(session, "OwnerStatus")
    r = session.post(
        f"{API}/billing/checkout",
        headers={"Authorization": f"Bearer {owner['token']}"},
        json={"origin_url": "https://app.example.com"},
        timeout=30,
    )
    assert r.status_code == 200, r.text
    sid = r.json()["session_id"]

    r2 = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers={"Authorization": f"Bearer {owner['token']}"},
        timeout=30,
    )
    assert r2.status_code == 200, f"Expected 200, got {r2.status_code}: {r2.text}"
    d = r2.json()
    # Required fields
    for key in ("status", "payment_status", "amount_total", "just_granted"):
        assert key in d, f"Missing key {key} in {d}"
    # Should not be 'paid' since no webhook fired
    assert d["payment_status"] in ("initiated", "unpaid", "no_payment_required"), d
    assert d["just_granted"] is False, d
    # If Stripe retrieval failed (expected via Emergent proxy), 'stripe_error' is acceptable
    # but not required


def test_billing_checkout_status_different_user_returns_404(session):
    owner = _register(session, "OwnerScope")
    other = _register(session, "OtherScope")
    r = session.post(
        f"{API}/billing/checkout",
        headers={"Authorization": f"Bearer {owner['token']}"},
        json={"origin_url": "https://app.example.com"},
        timeout=30,
    )
    sid = r.json()["session_id"]
    r2 = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers={"Authorization": f"Bearer {other['token']}"},
        timeout=30,
    )
    assert r2.status_code == 404, r2.text


def test_webhook_simulated_paid_grants_pro_idempotently(session):
    """Simulate webhook: directly set payment_status='paid' in mongo.
    First GET /billing/checkout-status should return just_granted=True, payment_status='paid',
    and set user's pro_until ~30 days. Second GET should return just_granted=False (idempotent).
    /auth/me should now show is_pro=True."""
    owner = _register(session, "PaidOwner")
    uid = owner["user"]["id"]
    h = {"Authorization": f"Bearer {owner['token']}"}

    r = session.post(
        f"{API}/billing/checkout",
        headers=h,
        json={"origin_url": "https://app.example.com"},
        timeout=30,
    )
    assert r.status_code == 200, r.text
    sid = r.json()["session_id"]

    # Sanity: user is not Pro yet
    me0 = session.get(f"{API}/auth/me", headers=h)
    assert me0.status_code == 200
    assert me0.json()["is_pro"] is False

    # Simulate webhook firing → txn flips to paid
    modified = _set_txn_paid(sid)
    assert modified == 1, f"Expected 1 modified row, got {modified}"

    # First call: should grant Pro
    r1 = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers=h,
        timeout=30,
    )
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    assert d1["payment_status"] == "paid", d1
    assert d1["just_granted"] is True, d1

    # User's pro_until is set, ~30 days from now
    user = _get_user(uid)
    assert user is not None
    pro_until_str = user.get("pro_until")
    assert pro_until_str, f"pro_until not set: {user}"
    pro_until = datetime.fromisoformat(pro_until_str)
    if pro_until.tzinfo is None:
        pro_until = pro_until.replace(tzinfo=timezone.utc)
    delta = pro_until - datetime.now(timezone.utc)
    assert 29 <= delta.days <= 30, f"pro_until delta is {delta.days} days, expected ~30"

    # /auth/me reflects is_pro=True
    me = session.get(f"{API}/auth/me", headers=h)
    assert me.status_code == 200
    assert me.json()["is_pro"] is True, me.json()
    assert me.json().get("pro_until")

    # Second call: idempotent — just_granted=False, still payment_status=paid
    r2 = session.get(
        f"{API}/billing/checkout-status/{sid}",
        headers=h,
        timeout=30,
    )
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["payment_status"] == "paid", d2
    assert d2["just_granted"] is False, d2
