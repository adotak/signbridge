# Runbook

## Local
| Task | Command |
|---|---|
| Full stack (Docker) | `make dev` / `./dev.ps1 dev` → web http://localhost:3000, API http://localhost:8000/docs, MinIO console http://localhost:9001 |
| No Docker (SQLite) | `./dev.ps1 local` (or `make api` + `make web`) |
| Tests | `make test` / `./dev.ps1 test` |
| Regenerate SignScript types | `make gen` / `./dev.ps1 gen` |
| New migration | `cd services/api && uv run alembic revision -m "..."` (hand-edit; keep ORM in sync — `test_migration_covers_all_orm_tables` enforces it) |

## Deploying to Kubernetes
Create the secret first, then apply the manifest:
```bash
kubectl create secret generic signbridge-api \
  --from-literal=SIGNBRIDGE_JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=SIGNBRIDGE_DATABASE_URL="postgresql+psycopg://USER:PASSWORD@HOST:5432/DB" \
  --from-literal=SIGNBRIDGE_CORS_ORIGINS="https://your-web-app.example"
kubectl apply -f infra/k8s/deployment.yaml
```
- With `SIGNBRIDGE_ENV` set to `staging` or `production`, the API refuses to start on the development JWT secret or
  on SQLite. The Docker image defaults to `production`; `docker-compose.yml` sets `development`.
- Keep one replica: call rooms and other state are held in memory (STUBS S11, S18).

## Health
- `GET /healthz` → `{"status":"ok","database":"ok"}`; `degraded` when the DB is unreachable.
- Every response carries `X-Request-ID`; quote it when reporting issues. Errors are RFC 7807 `application/problem+json`.

## Known issues
- Windows sandboxed shells: asyncio can't create its self-pipe socket inside some sandboxes, so FastAPI `TestClient` tests hang there; run `pytest` in a normal shell.
