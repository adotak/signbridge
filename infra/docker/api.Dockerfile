# syntax=docker/dockerfile:1.7
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /usr/local/bin/uv
WORKDIR /app

FROM base AS build
COPY pyproject.toml uv.lock ./
COPY services/nlp/pyproject.toml services/nlp/pyproject.toml
COPY services/api/pyproject.toml services/api/pyproject.toml
COPY services/recognition/pyproject.toml services/recognition/pyproject.toml
COPY services/tts/pyproject.toml services/tts/pyproject.toml
COPY services/nlp/src services/nlp/src
COPY services/api/src services/api/src
COPY services/recognition/src services/recognition/src
COPY services/tts/src services/tts/src
RUN uv sync --frozen --no-dev --package signbridge-api

FROM base AS runtime
RUN useradd --create-home --uid 10001 app
COPY --from=build /app/.venv /app/.venv
COPY services/nlp/src services/nlp/src
COPY services/api services/api
COPY services/recognition/src services/recognition/src
COPY services/tts/src services/tts/src
COPY data data
COPY ml/artifacts ml/artifacts
COPY packages/sign-core/schema packages/sign-core/schema
# Safe by default: the API refuses to start until real secrets are set. docker-compose.yml
# overrides this with "development".
ENV PATH="/app/.venv/bin:$PATH" SIGNBRIDGE_ENV=production
USER app
WORKDIR /app/services/api
EXPOSE 8000
# Apply migrations, seed (idempotent), then serve.
CMD ["sh", "-c", "alembic upgrade head && python -m signbridge_api.seed && uvicorn signbridge_api.main:app --host 0.0.0.0 --port 8000"]
