from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from signbridge_api.config import Settings
from signbridge_api.db import Database
from signbridge_api.main import create_app


@pytest.fixture
def settings() -> Settings:
    return Settings(
        database_url="sqlite+pysqlite:///:memory:",
        jwt_secret="test-secret-0123456789-abcdefghijklmnop",
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    app = create_app(settings, Database(settings.database_url))
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth(client: TestClient) -> dict[str, str]:
    r = client.post("/v1/auth/guest", json={"locale": "ur"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
