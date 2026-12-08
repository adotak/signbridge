# Demo script — Phase 0

1. `./dev.ps1 install` (or `make install`).
2. `./dev.ps1 local` (no Docker) — or `make dev` with Docker running.
3. Open http://localhost:8000/docs → `POST /v1/auth/guest` → copy `access_token` → **Authorize**.
   - `GET /v1/sign-languages` → `ASL`, `PSL`.
   - `GET /v1/signs?lang=PSL&query=tomorrow` → one `draft` sign `TOMORROW`.
   - `PUT /v1/me/preferences` `{"sign_language":"PSL","avatar_speed":1.25}` → echoed back.
   - `POST /v1/me/consents` `{"type":"mic","granted":true}` → 201.
   - `GET /v1/feature-flags` → `non_manual_signals: true`, others false.
4. Open http://localhost:3000 → redirected to `/en`. Switch language to **اردو** → layout flips to RTL, Nastaliq font.
5. Open **Hello avatar** → avatar renders in **T-pose**; FPS counter shows ≥ 30 on a mid-range laptop.
   - Toggle **Neutral** pose, change background/skin tone, enable **Highlight hands**, zoom, move **Eyebrows** slider.
   - With a screen reader: canvas is announced as "3D signing avatar, currently in T-pose"; pose changes are announced.
6. Keyboard only: Tab reaches "Skip to main content", nav, language select and every control with a visible focus ring.
