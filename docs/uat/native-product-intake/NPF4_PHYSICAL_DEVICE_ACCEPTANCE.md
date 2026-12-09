# NPF4 physical-device acceptance (Instruction 005 I4)

Separate Expo Go environment. Do **not** disturb the founder Metro / shared UAT session on the primary workspace.

## Isolated Expo Go setup (NZ Android / AU iOS)

1. Worktree only: `C:\Rveel-W5-NPF4-20261210`
2. Point backend at isolated project once deployed:
   - `EXPO_PUBLIC_BACKEND_URL=https://<npf4-deployment>.vercel.app`
   - Keep `EXPO_PUBLIC_DYNAMIC_SIGNALS_ASSET=1` and related Expo Go safety flags.
3. Start a **dedicated** Metro: `npx expo start -c --port 8082` (avoid the founder default port).
4. Scan the NPF4 Metro QR with Expo Go. Label the session “NPF4”.

## Checklist (record actual screenshots / notes)

1. Normal scan of a confirmed **unknown** product (public OFF absence).
2. Existing NPF page + **Add this product** CTA.
3. PacketContributionModal opens.
4. Photo capture (front mandatory).
5. Ingredients + nutrition review.
6. Submission authorisation (verified contributor credential).
7. Staged image upload succeeds.
8. Durable candidate receipt returned.
9. Confetti exactly once.
10. Honest **Received** state (no fabricated Product Page / score).
11. Force-close the app.
12. Founder runs authenticated reviewer approval with full findings (see `NPF4_FOUNDER_REVIEWER_PROCEDURE.md`).
13. Worker/Cron processes offline (device remains closed).
14. Reopen app.
15. Receipt restoration + actual processing status.
16. Confirm no fabricated Product Page or score from staging-only OFF.

## Explicit non-claim

A staging-only OFF product is **not** retrievable through the unchanged public OFF normal scan pipeline. That belongs to a later genuine public OFF acceptance instruction.

## Platforms

- Android Expo Go: required for this tranche where physically available.
- iOS Expo Go / TestFlight: exercise if available; note any platform not checked.
