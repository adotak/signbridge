# Cost Estimate (Phase 7 — Section 17)

## Per-session-hour unit economics

| Mode | Compute | Bandwidth | Est. cost / session-hour |
|---|---|---|---|
| **Edge mode** (default free tier) | On-device Whisper tiny/base + MediaPipe + Three.js | SignScript JSON (~5 KB/min) | **< \$0.002 / hr** |
| **Cloud mode** (GPU STT + API) | Shared GPU (`faster-whisper` batched) + FastAPI | Audio stream + SignScript JSON | **~\$0.04 – \$0.08 / hr** |

## Projected monthly infrastructure costs (assuming 10 hrs/user/month)

| Scale | Edge-first (80% edge / 20% cloud) | All-cloud |
|---|---|---|
| **100 users** | ~\$15 – \$25 / mo (single API + Postgres + R2) | ~\$50 – \$90 / mo |
| **1,000 users** | ~\$120 – \$200 / mo | ~\$450 – \$800 / mo |
| **10,000 users** | ~\$900 – \$1,500 / mo (autoscaled API + spot GPU) | ~\$4,000 – \$7,500 / mo |
