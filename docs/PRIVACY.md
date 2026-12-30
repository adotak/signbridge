# Privacy

## Principles implemented in Phase 0
- **Consent-first:** `POST /v1/me/consents` records granular, versioned consents (mic, camera, recording, data_improvement, analytics). Records are append-only; a new decision closes the previous grant (`revoked_at`). Every change is written to `audit_log`.
- **Guest by default:** no email or name is required. Guest tokens expire after 15 minutes.
- **Right to erasure:** `DELETE /v1/me` soft-deletes the user, wipes email/display name, and deletes preferences and consents immediately. A scheduled hard-delete job (Phase 6) will purge remaining rows within N days.
- **No PII in logs:** structured logs contain only request id, method, path, status and latency; request bodies are never logged.
- **Row-level security** is enabled on `user_preferences` and `consents` for non-owner database roles.
- **Ephemeral by default:** `sessions`/`transcripts` exist in the schema but nothing is persisted unless the user opts into history (Phase 1+).

## Biometrics
Face/hand landmarks and voice are treated as biometric data: never used for identification, no face-recognition features, sign recognition runs in the browser and sends neither video nor landmarks.

- Signs a user teaches are stored in that browser only, until the user exports them.
- Recordings made on "Record signs" stay in that browser until the person recording downloads them. They hold body and hand
  positions, a code, age group, region and signing hand; never a name, and video only with separate consent. "Finish and
  clear this device" deletes them. People can later ask for deletion by their code.
- Corrections are sent only when the user turns on "Send my corrections", and contain the two words, nothing else.
- MediaPipe's usage metrics are blocked by the Content-Security-Policy (ADR-0021).
- Speech input uses the browser's own speech recognition, which may send audio to the browser's maker. The home page says so.

## Regulatory notes (to complete with legal review)
- GDPR (EU users): lawful basis = consent; DPIA required for biometric processing.
- CCPA/CPRA (California): right to know/delete; no sale of personal data.
- Pakistan: Prevention of Electronic Crimes Act 2016 and the draft Personal Data Protection Bill — track final text.

## DPIA template (summary)
1. Processing description · 2. Necessity & proportionality · 3. Risks to rights (re-identification from landmarks, voice) · 4. Mitigations (on-device, minimisation, retention TTL, encryption) · 5. Sign-off.
