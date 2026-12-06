# Device evidence notes — SHARE2-CANDIDATE-20261207

## SH-01 — Expo Go Pixel 5 (emulator-5554)

Product: Barker’s THREE BERRY jam `9414732208565`

Observed in Share modal UI hierarchy + screenshots:

- Title: Share this product
- Label: Card created on 7 Dec 2026
- Caveat: Information may change. Open Rveel for the current assessment.
- Recipient expectation banner (link vs image honesty)
- Primary: Share product link
- Secondary: Share card image
- Copy product link
- Platform groups: link destinations (incl. More apps / Facebook / X) and Image destinations (Instagram / Snapchat / TikTok)
- Message summary shows published Rveel Score 60/100 and pillar lines (settled publication)

Screenshots:

- `sh01-share-modal-top.png`
- `sh01-share-modal-actions.png`
- `sh01-share-modal-platforms.png`
- `sh01-copy-link-toast.png` (attempted)

Third-party destination receive tests (WhatsApp/SMS/Teams/email/social): **NOT TESTED** — no configured recipient accounts on this emulator; do not invent PASS.

## SH-03 — Signed Android App Links

Package `com.truescan.foodscanner` installed on emulator-5554:

- `truscoreapi.vercel.app: verified`
- Signature fingerprint matches assetlinks.json (`49:B3:A0:…`)

Cold HTTPS open:

`https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims&ref=sh_e2e_test01`

→ Result showed Barker’s THREE BERRY jam (screenshot `sh03-https-deeplink-result.png`).

Warm/backgrounded reopen: task brought forward; Barker's Result still visible (`sh03-https-warm-start.png`).

Classification:

- Android App Links exact barcode open: **VERIFIED** on this signed install
- SHARE 2.0 sender UI on that signed APK: **not claimed** (APK may predate SHARE2 UI; UI verified on Expo Go candidate)
- iOS / TestFlight Universal Links: **NOT TESTED / external dependency**
- Deferred post-install linking: **UNSUPPORTED**

Expo Go is **not** used as App Links proof.
