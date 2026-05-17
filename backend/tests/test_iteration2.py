"""QuitWell iteration-2 backend pytest — tests 6 new enhancements:
1. /coach/chat rate-limit (20/h per owner -> 429)
2. /community/posts/{pid}/cheer per-owner dedupe
3. /community/cheered list
4. /health-milestones/{aid} by category (nicotine)
5. /health-milestones/{aid} unknown category falls back to 'other'
6. /reminders/prefs GET (default) + PUT (persist) + auth required
7. /reminders/test sends via Resend (or returns expected verified-domain error)
"""
import os
import uuid
import time
import threading
from datetime import datetime, timezone, timedelta
import requests
import pytest

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
if not BASE_URL:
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
def auth_user(session):
    email = uniq_email()
    r = session.post(f"{API}/auth/register", json={
        "email": email, "password": "secret123", "name": "Iter2 User"
    })
    assert r.status_code == 200, r.text
    d = r.json()
    return {"email": email, "token": d["token"], "user": d["user"]}


# ============== (2) Cheer per-owner dedupe ==============
def test_cheer_dedupe_same_owner_does_not_increment_twice(session):
    gid_a = f"CHA-{uuid.uuid4()}"
    gid_b = f"CHB-{uuid.uuid4()}"

    # author posts
    rp = session.post(f"{API}/community/posts",
        headers={"X-Guest-Id": gid_a},
        json={"body": "TEST iter2 cheer dedupe", "author_name": "T"})
    assert rp.status_code == 200, rp.text
    pid = rp.json()["id"]
    assert rp.json()["cheers"] == 0

    # First cheer from gid_b -> cheers 1, already_cheered False
    r1 = session.post(f"{API}/community/posts/{pid}/cheer",
        headers={"X-Guest-Id": gid_b})
    assert r1.status_code == 200, r1.text
    b1 = r1.json()
    assert b1["cheers"] == 1
    assert b1["already_cheered"] is False

    # Second cheer from SAME gid_b -> cheers stays 1, already_cheered True
    r2 = session.post(f"{API}/community/posts/{pid}/cheer",
        headers={"X-Guest-Id": gid_b})
    assert r2.status_code == 200, r2.text
    b2 = r2.json()
    assert b2["cheers"] == 1
    assert b2["already_cheered"] is True

    # Third cheer from DIFFERENT gid -> cheers 2
    gid_c = f"CHC-{uuid.uuid4()}"
    r3 = session.post(f"{API}/community/posts/{pid}/cheer",
        headers={"X-Guest-Id": gid_c})
    assert r3.status_code == 200, r3.text
    b3 = r3.json()
    assert b3["cheers"] == 2
    assert b3["already_cheered"] is False


# ============== (3) GET /community/cheered ==============
def test_my_cheers_list(session):
    gid_author = f"AUTH-{uuid.uuid4()}"
    gid_cheerer = f"CHE-{uuid.uuid4()}"

    rp = session.post(f"{API}/community/posts",
        headers={"X-Guest-Id": gid_author},
        json={"body": "TEST iter2 my-cheers list"})
    pid = rp.json()["id"]

    # Before cheer, list empty for cheerer
    r0 = session.get(f"{API}/community/cheered",
        headers={"X-Guest-Id": gid_cheerer})
    assert r0.status_code == 200
    assert pid not in r0.json()["post_ids"]

    # Cheer it
    session.post(f"{API}/community/posts/{pid}/cheer",
        headers={"X-Guest-Id": gid_cheerer})

    # Now in list
    r1 = session.get(f"{API}/community/cheered",
        headers={"X-Guest-Id": gid_cheerer})
    assert r1.status_code == 200
    assert pid in r1.json()["post_ids"]


# ============== (4) Health milestones — nicotine, 2h clean ==============
def test_health_milestones_nicotine_2h(session):
    gid = f"HM-{uuid.uuid4()}"
    quit_dt = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    rp = session.post(f"{API}/addictions",
        headers={"X-Guest-Id": gid},
        json={"name": "TEST_nic2h", "category": "nicotine",
              "quit_date": quit_dt, "daily_cost": 10.0,
              "unit_per_day": 10.0, "notes": ""})
    assert rp.status_code == 200, rp.text
    aid = rp.json()["id"]

    r = session.get(f"{API}/health-milestones/{aid}",
        headers={"X-Guest-Id": gid})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["category"] == "nicotine"
    # ~120 minutes clean (allow some skew)
    assert 115 <= body["minutes_clean"] <= 130, body
    ms = body["milestones"]
    assert isinstance(ms, list) and len(ms) >= 5
    # 20-min milestone unlocked
    m20 = next(m for m in ms if m["at_min"] == 20)
    assert m20["unlocked"] is True
    # 24h (1440min) milestone locked
    m1440 = next(m for m in ms if m["at_min"] == 24 * 60)
    assert m1440["unlocked"] is False
    assert m1440["minutes_until"] > 0


# ============== (5) Health milestones — unknown cat falls back ==============
def test_health_milestones_unknown_falls_back_to_other(session):
    gid = f"HMU-{uuid.uuid4()}"
    quit_dt = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    rp = session.post(f"{API}/addictions",
        headers={"X-Guest-Id": gid},
        json={"name": "TEST_unk", "category": "totally-made-up-cat",
              "quit_date": quit_dt})
    assert rp.status_code == 200
    aid = rp.json()["id"]

    r = session.get(f"{API}/health-milestones/{aid}",
        headers={"X-Guest-Id": gid})
    assert r.status_code == 200
    body = r.json()
    # iter_4: response category is now resolved bucket key (was raw input in iter_2)
    assert body["category"] in ("other", "totally-made-up-cat")
    # milestones come from 'other' (4 entries)
    assert len(body["milestones"]) == 4


# ============== (6) Reminder prefs — auth required, default, persist ==============
def test_reminder_prefs_requires_auth(session):
    r = session.get(f"{API}/reminders/prefs")
    assert r.status_code == 401

    r2 = session.put(f"{API}/reminders/prefs",
        json={"enabled": True, "hour": 8, "email_enabled": True,
              "timezone_offset_min": -300})
    assert r2.status_code == 401


def test_reminder_prefs_default_then_update(session, auth_user):
    hdr = {"Authorization": f"Bearer {auth_user['token']}"}

    # default
    r = session.get(f"{API}/reminders/prefs", headers=hdr)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["enabled"] is False
    assert d["hour"] == 9
    assert d["email_enabled"] is False
    assert d["timezone_offset_min"] == 0

    # update
    payload = {"enabled": True, "hour": 8, "email_enabled": True,
               "timezone_offset_min": -300}
    ru = session.put(f"{API}/reminders/prefs", headers=hdr, json=payload)
    assert ru.status_code == 200
    assert ru.json().get("ok") is True

    # verify persistence
    r2 = session.get(f"{API}/reminders/prefs", headers=hdr)
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["enabled"] is True
    assert d2["hour"] == 8
    assert d2["email_enabled"] is True
    assert d2["timezone_offset_min"] == -300


# ============== (7) /reminders/test — Resend integration ==============
def test_reminders_test_send(session, auth_user):
    hdr = {"Authorization": f"Bearer {auth_user['token']}"}
    r = session.post(f"{API}/reminders/test", headers=hdr, timeout=30)
    if r.status_code == 200:
        body = r.json()
        assert body.get("ok") is True
        assert body.get("email_id"), "email_id missing in successful response"
        print(f"Resend integration verified — email_id={body['email_id']}")
    elif r.status_code == 502:
        # Free tier verified-domain restriction: handler returns 502 if
        # resend.Emails.send raises (we log it). Treat as INTEGRATION VERIFIED.
        print(f"Resend returned 502 (likely verified-domain restriction) — body={r.text}")
        # Acceptable per review_request guidance
    else:
        pytest.fail(f"Unexpected status {r.status_code}: {r.text}")


# ============== (1) /coach/chat rate-limit — fire 20 in parallel, 21st = 429 ==============
@pytest.mark.slow
def test_coach_chat_rate_limit(session):
    gid = f"RL-{uuid.uuid4()}"
    headers = {"X-Guest-Id": gid, "Content-Type": "application/json"}

    def fire(i, results):
        try:
            r = requests.post(f"{API}/coach/chat", headers=headers,
                              json={"message": f"hi {i}"}, timeout=90)
            results.append(r.status_code)
        except Exception as e:
            results.append(f"err:{type(e).__name__}")

    # Fire 20 concurrent requests — let them complete naturally so hits[]
    # is fully populated. Each LLM call ~3-6s; concurrent so total ~10-30s.
    results: list = []
    threads = [threading.Thread(target=fire, args=(i, results)) for i in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=120)

    print(f"First-20 results: {results}")
    successes = sum(1 for s in results if s == 200)
    assert successes >= 15, f"Expected most first-20 to be 200, got {results}"

    # 21st request — rate limiter triggers BEFORE LLM call -> fast 429
    r = requests.post(f"{API}/coach/chat", headers=headers,
                      json={"message": "should be rate limited"}, timeout=30)
    assert r.status_code == 429, f"Expected 429, got {r.status_code}: {r.text}"
    detail = r.json().get("detail", "")
    assert "s" in detail.lower(), f"Detail should mention seconds: {detail}"
    # ensure detail looks like the friendly message
    assert any(k in detail.lower() for k in ["second", "try again", "breath"]), detail
