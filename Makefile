# SignBridge developer commands. On Windows without `make`, use ./dev.ps1 <target>.
.PHONY: dev up down install gen test test-py test-js lint typecheck api web seed migrate

dev: up            ## Full stack in Docker (postgres, redis, minio, api, web)

up:
	docker compose up --build

down:
	docker compose down

install:
	uv sync
	pnpm install
	pnpm -r --filter './packages/*' build

gen:               ## Regenerate SignScript types (TS + Pydantic) from the JSON Schema
	pnpm gen:types
	uv run python services/nlp/scripts/gen_models.py

test: test-py test-js

test-py:
	uv run pytest

test-js:
	pnpm -r test

lint:
	uv run ruff check services data
	uv run mypy services/api/src services/nlp/src
	pnpm format:check

typecheck:
	pnpm -r typecheck

api:               ## API only, SQLite, hot reload (no Docker needed)
	cd services/api && uv run uvicorn signbridge_api.main:app --reload --port 8000

web:
	pnpm --filter @signbridge/web dev

migrate:
	cd services/api && uv run alembic upgrade head

seed:
	uv run python -m signbridge_api.seed
