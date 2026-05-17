"""QuitWell backend pytest suite — covers auth, addictions, checkins,
cravings, community, AI coach, and guest->user migration."""
import os
import uuid
import time
import requests
import pytest

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
if not BASE_URL:
    # fallback to frontend/.env
    with open('/app/frontend/.env') as f:
        for line in f:
            if line.startswith('REACT_APP_BACKEND_URL'):
                BASE_URL = line.split('=', 1)[1].strip().strip('"').rstrip('/')

API = f"{BASE_URL}/api"


def uniq_email():
    return f"test_{uuid.uuid4().hex[:8]}@quitwelltest.io"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def guest_id():
    return f"TEST-{uuid.uuid4()}"


@pytest.fixture(scope="module")
def registered(session):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": "Test User"
    })
    assert r.status_code == 200, r.text
    data = r.json()
    return {"email": email, "password": "secret123", "token": data["token"], "user": data["user"]}


# ---------------- Root ----------------
def test_root(session):
    r = session.get(f"{API}/")
    assert r.status_code == 200
    d = r.json()
    assert d.get("app") == "QuitWell"
    assert d.get("status") == "ok"


# ---------------- Auth ----------------
def test_register_success(registered):
    assert registered["user"]["bonus_points"] == 50
    assert registered["user"]["email"] == registered["email"]
    assert isinstance(registered["token"], str) and len(registered["token"]) > 10


def test_register_duplicate(session, registered):
    r = session.post(f"{API}/auth/register", json={
        "email": registered["email"], "password": "secret123", "name": "Dup"
    })
    assert r.status_code == 400


def test_login_success(session, registered):
    r = session.post(f"{API}/auth/login", json={
        "email": registered["email"], "password": registered["password"]
    })
    assert r.status_code == 200
    assert "token" in r.json()


def test_login_bad_password(session, registered):
    r = session.post(f"{API}/auth/login", json={
        "email": registered["email"], "password": "wrongpw"
    })
    assert r.status_code == 401


def test_me_with_token(session, registered):
    r = session.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {registered['token']}"})
    assert r.status_code == 200
    assert r.json()["email"] == registered["email"]


def test_me_without_token(session):
    r = session.get(f"{API}/auth/me")
    assert r.status_code == 401


# ---------------- Protected requires owner ----------------
def test_protected_requires_owner(session):
    r = session.get(f"{API}/addictions")
    assert r.status_code == 401


# ---------------- Addictions (guest) ----------------
@pytest.fixture(scope="module")
def guest_addiction(session, guest_id):
    r = session.post(f"{API}/addictions",
        headers={"X-Guest-Id": guest_id},
        json={"name": "TEST_nicotine", "category": "substance",
              "quit_date": "2025-01-01T00:00:00+00:00",
              "daily_cost": 10.0, "unit_per_day": 20.0, "notes": "guest"})
    assert r.status_code == 200, r.text
    return r.json()


def test_create_addiction_guest(guest_addiction, guest_id):
    assert guest_addiction["owner_id"] == f"guest:{guest_id}"
    assert guest_addiction["name"] == "TEST_nicotine"


def test_list_addictions_guest_scoped(session, guest_id, guest_addiction):
    r = session.get(f"{API}/addictions", headers={"X-Guest-Id": guest_id})
    assert r.status_code == 200
    ids = [a["id"] for a in r.json()]
    assert guest_addiction["id"] in ids
    # other guest should not see
    r2 = session.get(f"{API}/addictions", headers={"X-Guest-Id": f"OTHER-{uuid.uuid4()}"})
    assert r2.status_code == 200
    assert guest_addiction["id"] not in [a["id"] for a in r2.json()]


def test_create_addiction_authed_scoped(session, registered, guest_addiction):
    r = session.post(f"{API}/addictions",
        headers={"Authorization": f"Bearer {registered['token']}"},
        json={"name": "TEST_alcohol", "category": "substance",
              "quit_date": "2025-01-15T00:00:00+00:00",
              "daily_cost": 5.0, "unit_per_day": 2.0, "notes": ""})
    assert r.status_code == 200
    aid = r.json()["id"]
    # authed list does not contain guest addiction
    r2 = session.get(f"{API}/addictions",
        headers={"Authorization": f"Bearer {registered['token']}"})
    ids = [a["id"] for a in r2.json()]
    assert aid in ids
    assert guest_addiction["id"] not in ids


def test_reset_addiction(session, guest_id, guest_addiction):
    r = session.post(f"{API}/addictions/{guest_addiction['id']}/reset",
        headers={"X-Guest-Id": guest_id})
    assert r.status_code == 200
    # verify quit_date updated
    r2 = session.get(f"{API}/addictions", headers={"X-Guest-Id": guest_id})
    item = next(a for a in r2.json() if a["id"] == guest_addiction["id"])
    assert item["quit_date"] != "2025-01-01T00:00:00+00:00"


# ---------------- Check-ins & Cravings ----------------
def test_checkins_guest(session, guest_id, guest_addiction):
    r = session.post(f"{API}/checkins", headers={"X-Guest-Id": guest_id},
        json={"addiction_id": guest_addiction["id"], "mood": 4,
              "stayed_clean": True, "note": "TEST"})
    assert r.status_code == 200
    cid = r.json()["id"]
    r2 = session.get(f"{API}/checkins", headers={"X-Guest-Id": guest_id})
    assert r2.status_code == 200
    assert cid in [c["id"] for c in r2.json()]


def test_cravings_guest(session, guest_id, guest_addiction):
    r = session.post(f"{API}/cravings", headers={"X-Guest-Id": guest_id},
        json={"addiction_id": guest_addiction["id"], "intensity": 7,
              "trigger": "stress", "coped_with": "walk", "resisted": True})
    assert r.status_code == 200
    r2 = session.get(f"{API}/cravings", headers={"X-Guest-Id": guest_id})
    assert r2.status_code == 200
    assert r.json()["id"] in [c["id"] for c in r2.json()]


def test_checkins_authed(session, registered):
    # Create addiction first
    r = session.post(f"{API}/addictions",
        headers={"Authorization": f"Bearer {registered['token']}"},
        json={"name": "TEST_a2", "category": "general",
              "quit_date": "2025-02-01T00:00:00+00:00"})
    aid = r.json()["id"]
    r2 = session.post(f"{API}/checkins",
        headers={"Authorization": f"Bearer {registered['token']}"},
        json={"addiction_id": aid, "mood": 3, "stayed_clean": True})
    assert r2.status_code == 200


# ---------------- Community ----------------
def test_community_post_and_cheer(session, guest_id):
    r = session.post(f"{API}/community/posts", headers={"X-Guest-Id": guest_id},
        json={"body": "TEST hello from guest", "author_name": "TestAnon"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    assert r.json()["cheers"] == 0

    r2 = session.get(f"{API}/community/posts")
    assert r2.status_code == 200
    assert pid in [p["id"] for p in r2.json()]

    r3 = session.post(f"{API}/community/posts/{pid}/cheer",
        headers={"X-Guest-Id": guest_id})
    assert r3.status_code == 200

    r4 = session.get(f"{API}/community/posts")
    p = next(p for p in r4.json() if p["id"] == pid)
    assert p["cheers"] == 1


# ---------------- Delete cascades ----------------
def test_delete_addiction_cascades(session, guest_id):
    # Create new addiction with checkin and craving
    r = session.post(f"{API}/addictions", headers={"X-Guest-Id": guest_id},
        json={"name": "TEST_todel", "category": "general",
              "quit_date": "2025-01-01T00:00:00+00:00"})
    aid = r.json()["id"]
    session.post(f"{API}/checkins", headers={"X-Guest-Id": guest_id},
        json={"addiction_id": aid, "mood": 3, "stayed_clean": True})
    session.post(f"{API}/cravings", headers={"X-Guest-Id": guest_id},
        json={"addiction_id": aid, "intensity": 5})

    rd = session.delete(f"{API}/addictions/{aid}", headers={"X-Guest-Id": guest_id})
    assert rd.status_code == 200

    # check cascade
    rc = session.get(f"{API}/checkins?addiction_id={aid}",
        headers={"X-Guest-Id": guest_id})
    assert all(c["addiction_id"] != aid for c in rc.json())
    rv = session.get(f"{API}/cravings?addiction_id={aid}",
        headers={"X-Guest-Id": guest_id})
    assert all(c["addiction_id"] != aid for c in rv.json())


# ---------------- Guest -> User migration ----------------
def test_guest_migration_on_register(session):
    gid = f"MIGRATE-{uuid.uuid4()}"
    # Create guest data
    r = session.post(f"{API}/addictions", headers={"X-Guest-Id": gid},
        json={"name": "TEST_migrate", "category": "general",
              "quit_date": "2025-01-01T00:00:00+00:00"})
    assert r.status_code == 200
    addiction_id = r.json()["id"]
    session.post(f"{API}/checkins", headers={"X-Guest-Id": gid},
        json={"addiction_id": addiction_id, "mood": 4, "stayed_clean": True})

    # Register with guest_id
    email = uniq_email()
    rr = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123",
        "name": "Migrator", "guest_id": gid
    })
    assert rr.status_code == 200
    token = rr.json()["token"]
    user_id = rr.json()["user"]["id"]

    # The migrated addiction should be accessible via authed call
    ra = session.get(f"{API}/addictions",
        headers={"Authorization": f"Bearer {token}"})
    ids = [a["id"] for a in ra.json()]
    assert addiction_id in ids
    migrated = next(a for a in ra.json() if a["id"] == addiction_id)
    assert migrated["owner_id"] == user_id

    # And no longer visible to old guest id
    rg = session.get(f"{API}/addictions", headers={"X-Guest-Id": gid})
    assert addiction_id not in [a["id"] for a in rg.json()]


# ---------------- AI Coach ----------------
def test_coach_chat_and_history(session, guest_id):
    r = session.post(f"{API}/coach/chat", headers={"X-Guest-Id": guest_id},
        json={"message": "I'm feeling a craving right now, what should I do?"},
        timeout=60)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "reply" in body
    assert isinstance(body["reply"], str)
    assert len(body["reply"]) > 5

    # history should have at least 2 messages (user + assistant) in order
    rh = session.get(f"{API}/coach/history", headers={"X-Guest-Id": guest_id})
    assert rh.status_code == 200
    msgs = rh.json()
    assert len(msgs) >= 2
    roles = [m["role"] for m in msgs]
    assert "user" in roles and "assistant" in roles
    # sorted ascending by created_at
    times = [m["created_at"] for m in msgs]
    assert times == sorted(times)
