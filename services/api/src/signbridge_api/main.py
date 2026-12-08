"""FastAPI application factory."""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .calls import calls_router
from .config import Settings, get_settings
from .db import Database
from .errors import install_error_handlers
from .routes import health_router, v1
from .routes_phase1 import phase1
from .routes_phase4 import phase4
from .routes_phase6 import phase6
from .ws import ws_router

logger = logging.getLogger("signbridge.api")


class JsonFormatter(logging.Formatter):
    """Structured JSON logs. Never log request bodies (may contain transcripts/PII)."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {"level": record.levelname, "logger": record.name, "msg": record.getMessage()}
        extra = getattr(record, "fields", None)
        if isinstance(extra, dict):
            payload.update(extra)
        return json.dumps(payload)


def _configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger("signbridge")
    root.handlers = [handler]
    root.setLevel(logging.INFO)


def create_app(settings: Settings | None = None, db: Database | None = None) -> FastAPI:
    settings = settings or get_settings()
    database = db or Database(settings.database_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if settings.database_url.startswith("sqlite"):
            database.create_all()
        if settings.seed_on_startup:
            from .seed import seed

            with database.session_factory() as s:
                seed(s, settings.lexicon_dir)
        yield

    _configure_logging()
    app = FastAPI(
        title="SignBridge API",
        version=__version__,
        description=(
            "Assistive spoken/written language <-> sign language platform. "
            "Sign output is machine-generated and may contain mistakes."
        ),
        lifespan=lifespan,
    )
    app.state.db = database
    app.dependency_overrides[get_settings] = lambda: settings

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def request_id_mw(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        rid = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        request.state.request_id = rid
        start = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        logger.info(
            "request",
            extra={
                "fields": {
                    "request_id": rid,
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "ms": round((time.perf_counter() - start) * 1000, 1),
                }
            },
        )
        return response

    install_error_handlers(app)
    app.include_router(health_router)
    app.include_router(v1)
    app.include_router(phase1)
    app.include_router(phase4)
    app.include_router(phase6)
    app.include_router(ws_router)
    app.include_router(calls_router)
    return app


app = create_app()
