# Runbook

## Local
| Task | Command |
|---|---|
| Full stack (Docker) | `make dev` / `./dev.ps1 dev` → web http://localhost:3000, API http://localhost:8000/docs, MinIO console http://localhost:9001 |
| No Docker (SQLite) | `./dev.ps1 local` (or `make api` + `make web`) |
| Tests | `make test` / `./dev.ps1 test` |
| Regenerate SignScript types | `make gen` / `./dev.ps1 gen` |
| New migration | `cd services/api && uv run alembic revision -m "..."` (hand-edit; keep ORM in sync — `test_migration_covers_all_orm_tables` enforces it) |

## Health
- `GET /healthz` → `{"status":"ok","database":"ok"}`; `degraded` when the DB is unreachable.
- Every response carries `X-Request-ID`; quote it when reporting issues. Errors are RFC 7807 `application/problem+json`.

## Known issues
- Windows sandboxed shells: asyncio can't create its self-pipe socket inside some sandboxes, so FastAPI `TestClient` tests hang there; run `pytest` in a normal shell.
