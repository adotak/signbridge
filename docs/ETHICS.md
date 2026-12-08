# Ethics

- **Nothing about us without us.** Deaf signers co-design, validate vocabulary and review avatar output. A Deaf advisory board has veto over public claims and sign validation.
- **Assistive, not a replacement.** Every screen that shows sign output shows: *"Sign output is machine-generated and may contain mistakes. For medical, legal or emergency situations use a certified human interpreter."* (`MACHINE_SIGN_DISCLAIMER` in `@signbridge/sign-core`).
- **No validation without a validator.** The seed loader refuses to mark a sign `validated` without a named reviewer; drafts are hidden in production.
- **Honest claims.** Never market as "real-time sign language interpreter". Experimental modes (continuous recognition) are labelled as such.
- **Fair compensation** for signers and reviewers; consent records and withdrawal for any recorded data.
- **Fairness.** Recognition accuracy will be reported across skin tone, lighting, handedness, age, gender and dialect before support is claimed. The placeholder avatar already offers five skin tones.
- **Content moderation** for community-submitted signs, with report/appeal flow (Phase 6).
