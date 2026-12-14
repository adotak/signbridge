from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


def test_community_proposals_and_voting(client: TestClient, auth: dict[str, str]) -> None:
    r = client.post(
        "/v1/lexicon/proposals",
        headers=auth,
        json={"sign_language": "PSL", "gloss": "PESHAWAR", "dialect_tag": "KP"},
    )
    assert r.status_code == 201
    pid = r.json()["id"]
    v = client.post(f"/v1/lexicon/proposals/{pid}/vote", headers=auth, json={"vote": "up"})
    assert v.status_code == 200
    assert v.json()["votes_up"] == 1


def test_one_vote_per_account(client: TestClient, auth: dict[str, str]) -> None:
    pid = client.post("/v1/lexicon/proposals", headers=auth, json={"gloss": "SWAT"}).json()["id"]
    other = {
        "Authorization": f"Bearer {client.post('/v1/auth/guest').json()['access_token']}"
    }

    def vote(headers: dict[str, str], choice: str) -> tuple[int, int]:
        r = client.post(
            f"/v1/lexicon/proposals/{pid}/vote", headers=headers, json={"vote": choice}
        )
        return r.json()["votes_up"], r.json()["votes_down"]

    assert [vote(auth, "up") for _ in range(3)] == [(1, 0)] * 3
    assert vote(other, "up") == (2, 0)
    assert vote(auth, "down") == (1, 1)


@pytest.mark.parametrize(
    ("transcript", "summary", "actions", "count"),
    [
        ("Take 2.5 mg daily. Please rest.", "Take 2.5 mg daily. Please rest.", ["Please rest"], 2),
        ("Dr. Khan is here. Any pain?", "Dr. Khan is here. Any pain?", [], 2),
        ("One\nTwo", "One. Two.", [], 2),
        ("دوا لیں۔آرام کریں۔", "دوا لیں۔ آرام کریں۔", [], 2),
    ],
)
def test_summary_keeps_decimals_and_titles(
    client: TestClient, transcript: str, summary: str, actions: list[str], count: int
) -> None:
    body = client.post("/v1/summaries", json={"transcript": transcript}).json()
    assert body["summary"] == summary
    assert body["action_items"] == actions
    assert body["sentence_count"] == count


def test_summaries_dev_keys_and_data_export(client: TestClient, auth: dict[str, str]) -> None:
    s = client.post(
        "/v1/summaries",
        json={"transcript": "Welcome to class. Please bring 2 books tomorrow. Goodbye."},
    )
    assert s.status_code == 200
    assert len(s.json()["action_items"]) == 1

    k = client.post("/v1/dev/keys", headers=auth, json={"name": "University LMS"})
    assert k.status_code == 201
    assert k.json()["api_key"].startswith("sb_live_")
    u = client.get("/v1/dev/usage", headers=auth)
    assert u.status_code == 200
    assert len(u.json()["keys"]) == 1

    exp = client.get("/v1/me/data-export", headers=auth)
    assert exp.status_code == 200
    assert "consents" in exp.json()
