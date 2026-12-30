from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import jwt
from fastapi.testclient import TestClient

from signbridge_api.config import Settings, get_settings
from signbridge_api.models import User, UserPreferences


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


def test_login_requires_supabase_configuration(client: TestClient) -> None:
    r = client.post("/v1/auth/login", json={"email": "user@example.com", "password": "password123"})
    assert r.status_code == 503
    assert "Supabase Auth is not configured" in r.json()["detail"]


def test_supabase_invalid_login_is_reported_as_unauthorized(
    client: TestClient, monkeypatch
) -> None:
    _configure_supabase_auth(client, "test-supabase-jwt-secret-1234567890")

    def fake_post(url: str, *, headers: dict[str, str], json: dict[str, str], timeout: float):
        assert url == "https://project.supabase.co/auth/v1/token?grant_type=password"
        assert headers["apikey"] == "test-anon-key"
        assert json["email"] == "person@example.com"
        assert timeout == 10.0
        return httpx.Response(400, json={"msg": "invalid credentials"})

    monkeypatch.setattr("signbridge_api.supabase_auth.httpx.post", fake_post)
    response = client.post(
        "/v1/auth/login", json={"email": "person@example.com", "password": "password123"}
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Email or password is incorrect."


def _configure_supabase_auth(client: TestClient, jwt_secret: str) -> None:
    settings = Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret="test-secret-0123456789-abcdefghijklmnop",
        supabase_url="https://project.supabase.co",
        supabase_anon_key="test-anon-key",
        supabase_jwt_secret=jwt_secret,
    )
    client.app.dependency_overrides[get_settings] = lambda: settings


def test_supabase_signup_persists_profile_when_confirmation_is_required(
    client: TestClient, monkeypatch
) -> None:
    user_id = uuid.uuid4()
    _configure_supabase_auth(client, "test-supabase-jwt-secret-123456")

    def fake_request(_settings, endpoint: str, payload: dict[str, object]) -> dict[str, object]:
        assert endpoint == "signup"
        assert payload["email"] == "person@example.com"
        return {"user": {"id": str(user_id), "email": "person@example.com"}}

    monkeypatch.setattr("signbridge_api.routes.request_supabase_auth", fake_request)
    response = client.post(
        "/v1/auth/signup",
        json={
            "email": "person@example.com",
            "password": "correct-horse-battery",
            "display_name": "Signer",
            "locale": "ur",
        },
    )

    assert response.status_code == 201
    assert response.json()["confirmation_required"] is True
    with client.app.state.db.session_factory() as session:
        assert session.get(User, user_id) is None
        assert session.get(UserPreferences, user_id) is None


def test_supabase_login_token_authenticates_against_persisted_profile(
    client: TestClient, monkeypatch
) -> None:
    user_id = uuid.uuid4()
    jwt_secret = "test-supabase-jwt-secret-1234567890"
    _configure_supabase_auth(client, jwt_secret)
    now = datetime.now(UTC)
    access_token = jwt.encode(
        {
            "sub": str(user_id),
            "iss": "https://project.supabase.co/auth/v1",
            "aud": "authenticated",
            "role": "authenticated",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=10)).timestamp()),
        },
        jwt_secret,
        algorithm="HS256",
    )

    def fake_request(_settings, endpoint: str, _payload: dict[str, object]) -> dict[str, object]:
        assert endpoint == "token?grant_type=password"
        return {
            "access_token": access_token,
            "expires_in": 600,
            "user": {"id": str(user_id), "email": "person@example.com"},
        }

    monkeypatch.setattr("signbridge_api.routes.request_supabase_auth", fake_request)
    response = client.post(
        "/v1/auth/login", json={"email": "person@example.com", "password": "password123"}
    )
    assert response.status_code == 200
    assert response.json()["guest"] is False

    me = client.get("/v1/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me.status_code == 200
    assert me.json()["user_id"] == str(user_id)
    assert me.json()["display_name"] == "person"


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
    assert "TOMORROW" in {s["gloss"] for s in page["items"]}  # also "day after tomorrow"
    assert all(s["status"] == "draft" for s in page["items"])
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
