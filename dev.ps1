<#
.SYNOPSIS
  Windows equivalent of the Makefile.  Usage: ./dev.ps1 <target>
  Targets: dev | down | install | gen | test | lint | typecheck | api | web | local
#>
param([Parameter(Position = 0)][string]$Target = "help")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Uv { python -m uv @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }
function Pn { pnpm @args; if ($LASTEXITCODE) { exit $LASTEXITCODE } }

switch ($Target) {
  "dev"       { docker compose up --build }
  "down"      { docker compose down }
  "install"   { Uv sync; Pn install; Pn --filter "./packages/*" build }
  "gen"       { Pn gen:types; Uv run python services/nlp/scripts/gen_models.py }
  "test"      { Uv run pytest; Pn -r test }
  "lint"      { Uv run ruff check services data; Uv run mypy services/api/src services/nlp/src }
  "typecheck" { Pn -r typecheck }
  "api"       { Push-Location services/api; Uv run uvicorn signbridge_api.main:app --reload --port 8000; Pop-Location }
  "web"       { Pn --filter @signbridge/web dev }
  "local"     {
    # No-Docker dev: API on SQLite + web dev server in two windows.
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot'; ./dev.ps1 api"
    ./dev.ps1 web
  }
  default     { Get-Help $PSCommandPath -Detailed }
}
