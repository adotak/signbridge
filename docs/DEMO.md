# Demo script — Phase 0

1. `./dev.ps1 install` (or `make install`).
2. `./dev.ps1 local` (no Docker) — or `make dev` with Docker running.
3. Open http://localhost:8000/docs → `POST /v1/auth/guest` → copy `access_token` → **Authorize**.
   - `GET /v1/sign-languages` → `ASL`, `PSL`.
   - `GET /v1/signs?lang=PSL&query=tomorrow` → `draft` signs including `TOMORROW`.
   - `PUT /v1/me/preferences` `{"sign_language":"PSL","avatar_speed":1.25}` → echoed back.
   - `POST /v1/me/consents` `{"type":"mic","granted":true}` → 201.
   - `GET /v1/feature-flags` → `non_manual_signals: true`, others false.
4. Open http://localhost:3000 → redirected to `/en`. Switch language to **اردو** → layout flips to RTL, Nastaliq font.
5. Open **Hello avatar** → avatar renders in **T-pose**; FPS counter shows ≥ 30 on a mid-range laptop.
   - Toggle **Neutral** pose, change background/skin tone, enable **Highlight hands**, zoom, move **Eyebrows** slider.
   - With a screen reader: canvas is announced as "3D signing avatar, currently in T-pose"; pose changes are announced.
6. Keyboard only: Tab reaches "Skip to main content", nav, language select and every control with a visible focus ring.

---

# Demo script — Phase 1 (Pre-recorded video + synced captions & avatar)

1. Start API + Web (`./dev.ps1 local` or `make dev`).
2. Open http://localhost:3000/en/watch (or `/ur/watch` for RTL Urdu).
3. Built-in 2-minute sample lesson loads automatically via `POST /v1/media/process` (or falls back cleanly if API is stopped).
4. Press **Play**:
   - Captions update in sync (speaker badge + high-contrast bar, max 3 lines).
   - Avatar animates through glosses with SLERP co-articulation; words without a recording (`AYESHA`, `SIGNBRIDGE`) are fingerspelled; questions raise/furrow brows; negations shake head.
5. Test **Pause**, **Seek** slider, **Signing speed** (0.5×–1.5×), **Replay last 5 s (slow)**, **Avatar position** (left/right), **Size**, and **Caption contrast/size**.
6. Optionally upload any local `.mp4`/`.webm` video + `.vtt`/`.srt` file.
7. Click **Report a wrong sign** → rate Understandable/Natural, pick an error tag, submit → persisted via `POST /v1/reviews`.

---

# Demo script — Phase 2 (Browser Extension MV3)

1. Build the extension: `pnpm --filter @signbridge/extension build` (outputs `apps/extension/dist/`).
2. Open Chrome/Edge → `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `apps/extension/dist`.
3. Open a YouTube video with captions (e.g. CC enabled):
   - Closed Shadow DOM overlay mounts automatically with avatar panel + high-contrast caption bar + mandatory disclaimer.
   - Keyboard shortcuts: `Alt+S` (toggle avatar), `Alt+C` (toggle captions), `Alt+↑`/`↓` (speed).
   - Ads (`ad-showing`) pause the avatar automatically.
4. On any generic `<video>` site: click the extension icon → **Activate on this tab** (optional host permission / activeTab).
5. To test live tab-audio WebSocket mode: start the API (`./dev.ps1 api`), check the audio consent box in the popup, and click **Start live tab audio STT** (shows honest degraded notice in stub mode while translating any caption stream).

---

# Demo script — Phase 3 (Live Calls)

1. Start API + Web (`./dev.ps1 local` or `make dev`).
2. Browser A (Hearing): open http://localhost:3000/en/call → enter name `Imran`, role `Hearing participant`, check consent → **Join call**. Copy the **Room** code (e.g. `a1b2c3d4`).
3. Browser B (Deaf): open http://localhost:3000/ur/call?room=a1b2c3d4 → enter name `Ayesha`, role `Deaf signer`, sign language `PSL`, check consent → **Join call**.
4. Verify:
   - Persistent **"Machine translation in use"** indicator is visible on both sides.
   - In Browser A, type or speak via mic ("Are you coming to Peshawar tomorrow?") → Browser B shows color-coded caption beside Imran's tile and animates Ayesha's PSL avatar adjacent to the speaker tile (with `catchUp` keeping lag ≤ 2.5 s).
   - In Browser B, send a signer reply ("Yes I am ready") → Browser A displays it in the transcript and speaks it via browser TTS.
   - Toggle **Share speech/captions** off mid-call → server blocks further speech translation immediately.
5. Run the 50-room load test: `.venv/Scripts/python.exe tests/load/ws_50_rooms.py` (or `k6 run tests/load/calls_load.js`).

---

# Demo script — Translator, dictionary and teaching

1. Start API + Web (`./dev.ps1 local` or `make dev`) and open http://localhost:3000/en.
2. **Text to sign:** choose "I need a doctor", then `mujhe madad chahiye`. The avatar performs the recorded signs; the
   word chips follow along. Type "I need water": *water* has a dashed outline because it is spelled.
3. **Sign to text:** choose **Sign to text and speech → Turn on camera**. Make one sign, lower your hands, repeat. When it
   isn't sure it offers choices; choosing one teaches it for this visit. Try **Letters** too.
4. **Dictionary:** search `hospital` or `ہسپتال`, play it slowly, then **See the real signer** to compare.
5. **Teach a sign:** choose *water*, make the sign three times, save. Go back to Translate and type "I need water".
6. **Face to face** shows both directions side by side.
7. Stop the API and sign a sentence: it still works, in the written word order, and says so.

---

# Demo script — Phase 5 (Mobile App + AR)

1. Run mobile unit tests: `pnpm --filter @signbridge/mobile test`.
2. Start Expo dev server: `pnpm --filter @signbridge/mobile start` (scan QR with Expo Go / Android emulator).
3. Test **HUD AR** tab: grant camera permission, tap **Simulate Speech** (HUD captions + glosses over camera), tap **Test Doorbell** / **Test Alarm** (visual alert + haptic vibration).
4. Test **Counter** tab: two-way split screen with `expo-speech` TTS.
5. Test **Emergency** tab: switch between `EN` / `UR` / `PS`, tap **Call an ambulance**, test **Speak** and **Share (WhatsApp)**.
6. In the web app, open http://localhost:3000/en/ar to test the WebXR `immersive-ar` check and HUD fallback.

---

# Demo script — realistic signers and recording

1. http://localhost:3000/en → type "I need a doctor. My mother is ill" → **Sign it**. Open **Avatar** to switch between Bilal,
   Ayesha and the simple figure, and to change skin tone.
2. **Sign to text and speech** → sign two or three known words with a pause after each → a sentence appears, with the signs
   below it.
3. **Live call** → join → **Sign to the camera** → **Send to the call**: the other side reads and hears the sentence.
4. **Teach a sign → Help SignBridge learn: record signs** → go through consent → record one word → **Download recordings** →
   `node ml/train/train.mjs signbridge-P01.zip`.
