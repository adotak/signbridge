from __future__ import annotations

from fastapi.testclient import TestClient

SAMPLE_VTT = """WEBVTT

00:00:00.000 --> 00:00:03.000
<v Teacher>Hello everyone! Welcome to class today.

00:00:03.500 --> 00:00:07.000
Are you coming to Peshawar tomorrow?
"""


def test_translate_text_to_sign_asl_and_psl(client: TestClient) -> None:
    r = client.post(
        "/v1/translate/text-to-sign",
        json={"text": "Are you coming to class tomorrow?", "sign_language": "PSL"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["sign_language"] == "PSL"
    assert body["segments"][0]["sentence_type"] == "yes_no_question"
    glosses = [t["gloss"] for t in body["segments"][0]["tokens"] if t["type"] == "sign"]
    assert glosses[0] == "TOMORROW"

    bad = client.post(
        "/v1/translate/text-to-sign",
        json={"text": "Hello", "sign_language": "XYZ"},
    )
    assert bad.status_code == 422


def test_media_process_and_fetch(client: TestClient) -> None:
    r = client.post(
        "/v1/media/process",
        json={"sign_language": "PSL", "captions_text": SAMPLE_VTT, "title": "Intro lesson"},
    )
    assert r.status_code == 201, r.text
    job = r.json()
    assert job["status"] == "ready"
    assert len(job["cues"]) == 2
    assert len(job["sign_scripts"]) == 2
    # Second cue contains OOV "Peshawar" -> fingerspelled
    second_tokens = job["sign_scripts"][1]["segments"][0]["tokens"]
    assert any(t["type"] == "fingerspell" and t["text"] == "PESHAWAR" for t in second_tokens)

    fetched = client.get(f"/v1/media/{job['job_id']}")
    assert fetched.status_code == 200
    assert fetched.json()["fingerprint"] == job["fingerprint"]


def test_media_process_without_captions_is_honest(client: TestClient) -> None:
    r = client.post(
        "/v1/media/process",
        json={"sign_language": "ASL", "source_url": "https://example.com/video.mp4"},
    )
    assert r.status_code == 201
    assert r.json()["status"] == "needs_captions"
    assert "stub" in (r.json()["notice"] or "").lower()


def test_reviews_create_and_list(client: TestClient, auth: dict[str, str]) -> None:
    r = client.post(
        "/v1/reviews",
        headers=auth,
        json={
            "target_type": "translation",
            "target_id": "psl:TOMORROW",
            "rating_understandable": 4,
            "rating_natural": 3,
            "error_tag": "handshape",
            "comment": "Right hand needs higher chest location.",
        },
    )
    assert r.status_code == 201, r.text
    listing = client.get("/v1/reviews", params={"target_type": "translation"})
    assert listing.status_code == 200
    assert len(listing.json()) == 1
    assert listing.json()[0]["error_tag"] == "handshape"
