# Founder feature restoration — evidence record (3 December 2026)

Branch `fix/w5-restore-founder-features-20261203`, from `7b8a39f00cc0a93712c24c536fce4196830ded7c`. Tag `w5-restore-founder-features-20261203`. Commit SHAs are listed in `docs/uat/UAT_INTEGRATION_SHA_LIST.md`.

Runtime: one Metro (`exp://192.168.1.228:8081`), Expo Go on the Pixel 5 emulator (Android user 0, founder contributor `rveel_808e9d6833967723`, and Android user 10, an ordinary second identity). Backend `https://truscoreapi.vercel.app`, `authorityEnv=production`. iOS and the founder's phone were not checked.

All live submissions use wording read from the physical packet. Screenshots are in `docs/uat/evidence/w5-restore-founder-features-20261203/`.

## Status

| Function | Status |
| --- | --- |
| Thumbs Up / Down community agreement | VERIFIED ON EMULATOR, VERIFIED ON PRODUCTION |
| User contribution and celebration | VERIFIED ON EMULATOR, VERIFIED ON PRODUCTION |
| Pillar-specific Add (FM-02) | VERIFIED ON EMULATOR |
| Claims NR: add packet claims | VERIFIED ON EMULATOR, VERIFIED ON PRODUCTION |
| Claims NR: "There are no claims on the packet" (FM-03R) | Option VERIFIED ON EMULATOR; live attestation NOT TESTED |
| CF-04 server gate | BLOCKED |
| Share cards and HTTPS link | VERIFIED ON EMULATOR |
| Web landing page `/barcode/{bc}` | VERIFIED ON PRODUCTION |
| Android App Links / iOS Universal Links | BLOCKED |
| Phone | NOT TESTED |

## Thumbs

- A contributor cannot agree with their own fact: Origins and Packet Claims show "You contributed this information, so you cannot agree with it." (`01`, `02`).
- The second identity agreed with Origins (count 1, toast "Thanks for your contribution") and Ingredients (count 1). A repeated tap kept the count at 1. Production agreement reads returned count 1 for both groups (`03`).
- Counts survived an Expo Go force-stop and relaunch on both identities and a rescan from History (`04`).
- Thumbs Down opens the Change journey for that card.
- Nutrition shows no thumbs because Barker's has no community nutrition fact (`eligible:false`), so nothing is forced.
- After a second packet claim was admitted, the Packet Claims thumbs bar stayed hidden until the next rescan, then returned at count 0 for the new two-claim target set (`10`). Fail-closed, but the agreement read is not refreshed after admission.

## Contributions

| Barcode | Contribution | Server record | Celebration |
| --- | --- | --- | --- |
| 9414732208565 | Origins: made in New Zealand | `origins\|made_in`, seq 16 | admitted before this run's celebration checks |
| 9414732208565 | Packet claim "Gluten free" | `packet_claims\|register:gluten\|scope:established_packet_statement`, seq 17 | yes, once (`05`) |
| 9414732208565 | Ingredients Change | `ingredients_nutrition\|ingredients_text`, seq 18 | yes (`06`, `07`) |
| 4088700300930 | Packet claim "No preservatives" via the Claims pillar Add | `packet_claims\|statement:no preservatives`, seq 19 | yes |
| 9414732208565 | Packet claim "No added preservatives, colours or flavours" | `packet_claims\|statement:no added preservatives, colours or flavours`, seq 20 | only after admission (`08`, `09`) |

- Offline: with airplane mode on, Submit showed "We couldn't submit this yet. Your contribution has been saved on this device so you can try again." No celebration, draft kept (`08`). After reconnecting, Submit was admitted once (seq 20, no duplicate) and only then celebrated (`09`).
- Rejected: a fresh ordinary production credential (`rveel_6a54bb097be7703c`) posting a free-text packet claim received 403 `mvp_preselected_only_evidence_action_forbidden`, and nothing was admitted. The on-device rejected notice could not be exercised live because Expo Go on Android user 10 failed to download the bundle (`ProtocolException` on the chunked response); it is covered by unit tests.
- Founder enrolment is server-side only: production `RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST` gained `rveel_808e9d6833967723`, and the authority logs `founder_mvp_input_bypass` with `viaAllowlist:true`. No privileged value is in any `EXPO_PUBLIC_*` variable. The phone's contributor id was not obtained, so the phone is not enrolled.

## Pillar Add and Claims NR

- Grandessa 4088700300930 (Claims NR): the Claims pillar shows "We need more information for Claims", "Add packet claims >" and "There are no claims on the packet" (`11`).
- After "No preservatives" was admitted, the absence option was withdrawn (`12`). Claims stays NR because the statement is not mapped to the Claims register; that is the governed outcome.
- Barker's Claims (Rated 15/25) shows an empty pillar body (`13`). This is by contract when there are no stories, prompts or links; flagged for UX review.
- The FM-03R attestation was not submitted live: no claims-free packet could be verified, and attesting on the Grandessa packet would be false. Its celebration is unit-tested.
- CF-04 is BLOCKED: a server gate would need the governed pipeline inside a RED route.

## Share

- The Rated Packet Claims card shows the published 60/100, the pillars, the claims text and "Open in Rveel" (`14`). The link is `https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims&src=copy&utm_…` (`15`).
- NR shares show "UnRevealed?" with no number or score colour, for both the score and Packet Claims cards (`16`, `17`).
- "Share as image" sends the image only; Expo Go's `expo-sharing` cannot attach a caption.
- The landing page returns 200 for known and unknown barcodes and shows a locked teaser (`18`). "Open this product in Rveel" opened the installed app on the product through the custom scheme.
- Chrome did not redirect to Google Play when the app was disabled. The landing script still carries `S.browser_fallback_url` to Play, which other browsers may follow.
- App Links are BLOCKED: production `assetlinks.json` lists only the public React Native debug fingerprint, not the installed build's signing key, and the AASA `TEAM_ID` is a placeholder because `APPLE_TEAM_ID` is unset. Changing either is AMBER. No internal EAS build was made.

## Other defects seen

- The onboarding "Skip Intro" control overlaps the status bar and does not respond to taps (`19`).
- The share card's empty-state copy says "you can add them now".

## Regression

- `tsc` clean.
- Full Jest: 204 suites, 2,179 tests, 9 failed and 2,170 passed. The 6 failing suites match baseline `7b8a39f` exactly: `materializeFrozenBenchmarkAttribution`, `csvDatabaseService`, `truscoreEndToEnd`, `userContributionE2E`, `scanningWorkflow`, `productLookup`.
- Evidence Authority and Community Agreement suites: 116 of 116 pass.
