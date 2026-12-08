from __future__ import annotations

from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
    assert r.json()["database"] == "ok"
    assert "X-Request-ID" in r.headers


def test_request_id_is_propagated(client: TestClient) -> None:
    r = client.get("/healthz", headers={"X-Request-ID": "abc123"})
    assert r.headers["X-Request-ID"] == "abc123"


def test_guest_auth_and_me(client: TestClient, auth: dict[str, str]) -> None:
    r = client.get("/v1/me", headers=auth)
    assert r.status_code == 200
    body = r.json()
    assert body["guest"] is True
    assert body["locale"] == "ur"


def test_missing_and_bad_token_are_problem_json(client: TestClient) -> None:
    r = client.get("/v1/me")
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    assert r.json()["title"] == "Unauthorized"
    r = client.get("/v1/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401


def test_login_is_honest_stub(client: TestClient) -> None:
    r = client.post("/v1/auth/login")
    assert r.status_code == 501
    assert "guest" in r.json()["detail"]


def test_validation_error_shape(client: TestClient) -> None:
    r = client.post("/v1/auth/guest", json={"locale": "not a locale"})
    assert r.status_code == 422
    assert r.json()["title"] == "Validation error"
    assert r.json()["errors"]


def test_feature_flags(client: TestClient, auth: dict[str, str]) -> None:
    r = client.get("/v1/feature-flags", headers=auth)
    assert r.status_code == 200
    flags = {f["key"]: f["enabled"] for f in r.json()}
    assert flags["non_manual_signals"] is True
    assert flags["csl_recognition_experimental"] is False


def test_sign_languages_and_signs(client: TestClient) -> None:
    r = client.get("/v1/sign-languages")
    assert [x["code"] for x in r.json()] == ["ASL", "PSL"]
    r = client.get("/v1/signs", params={"lang": "PSL", "query": "tomorrow"})
    assert r.status_code == 200
    page = r.json()
    assert page["total"] == 1
    assert page["items"][0]["gloss"] == "TOMORROW"
    assert page["items"][0]["status"] == "draft"
    r = client.get("/v1/signs", params={"lang": "ASL", "limit": 5})
    assert len(r.json()["items"]) == 5
    assert r.json()["total"] >= 50


def test_preferences_roundtrip(client: TestClient, auth: dict[str, str]) -> None:
    r = client.get("/v1/me/preferences", headers=auth)
    assert r.status_code == 200
    assert r.json()["ui_language"] == "ur"
    r = client.put(
        "/v1/me/preferences",
        headers=auth,
        json={"sign_language": "PSL", "avatar_speed": 1.25, "caption_font_size": 32},
    )
    assert r.status_code == 200, r.text
    assert r.json()["sign_language"] == "PSL"
    assert r.json()["avatar_speed"] == 1.25
    r = client.put("/v1/me/preferences", headers=auth, json={"avatar_speed": 3})
    assert r.status_code == 422
    r = client.put("/v1/me/preferences", headers=auth, json={"sign_language": "XYZ"})
    assert r.status_code == 422


def test_consents_append_only_and_revocation(client: TestClient, auth: dict[str, str]) -> None:
    r1 = client.post("/v1/me/consents", headers=auth, json={"type": "mic", "granted": True})
    r2 = client.post("/v1/me/consents", headers=auth, json={"type": "mic", "granted": False})
    assert r1.status_code == 201 and r2.status_code == 201
    rows = client.get("/v1/me/consents", headers=auth).json()
    assert len(rows) == 2
    assert rows[0]["granted"] is True and rows[0]["revoked_at"] is not None
    assert rows[1]["granted"] is False


def test_right_to_erasure(client: TestClient, auth: dict[str, str]) -> None:
    client.post("/v1/me/consents", headers=auth, json={"type": "camera", "granted": True})
    assert client.delete("/v1/me", headers=auth).status_code == 204
    assert client.get("/v1/me", headers=auth).status_code == 401


def test_openapi_is_versioned(client: TestClient) -> None:
    spec = client.get("/openapi.json").json()
    paths = [p for p in spec["paths"] if p != "/healthz"]
    assert paths and all(p.startswith("/v1/") for p in paths)
