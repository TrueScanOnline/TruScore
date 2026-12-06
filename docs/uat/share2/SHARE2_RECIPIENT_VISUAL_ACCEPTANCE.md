# SHARE 2.0 — Recipient Visual Acceptance (SH-07…SH-12)

**Release ID:** `SHARE2-CANDIDATE-20261207`  
**Branch:** `feat/w5-share2-viral-growth-20261207`

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| SH-07 | Share Presentation Model + variants A/B/C | IMPLEMENTED | `sharePresentationModel.ts` |
| SH-08 | Branded OG preview (1200×630 public-safe) | IMPLEMENTED | `/api/share-og-image`, landing meta |
| SH-09 | Square / feed / story layouts | IMPLEMENTED (sender controls) | `ShareProductStoryCard` layoutVariant |
| SH-10 | Card created on + proof limitations | PRESERVED / documented | representation record |
| SH-11 | Receiver-side destination tests | PARTIAL — see matrix | device notes |
| SH-12 | Tracker extension | IMPLEMENTED | this file + master tracker |

## Publication contracts

| Variant | Scores allowed? | Surface |
|---|---|---|
| A in-app image | Yes, if authorised settled publication | ShareProductStoryCard |
| B public OG | **No** | shareOgImageSvg / share-og-image |
| C landing | **No** | shareLandingHtml |

## Platform receive matrix (honest)

| Platform | Preferred payload | Clickable preview | Status |
|---|---|---|---|
| WhatsApp | Text + HTTPS (OG when supported) | PARTIAL / platform-dependent | NOT TESTED receive |
| SMS / Messages | Text + HTTPS | PARTIAL | NOT TESTED receive |
| Native sheet | Text + HTTPS and/or image | FALLBACK | Emulator UI only |
| Teams / Email | Via OS sheet | FALLBACK | NOT TESTED |
| Facebook / X | URL + OG | PARTIAL | NOT TESTED |
| Instagram / Snap / TikTok | Image; link not guaranteed | PARTIAL | NOT TESTED; no new SDKs |

## OG note

Preview is SVG (`image/svg+xml`). Some destinations prefer PNG/JPEG and may ignore SVG — document as limitation; title/description remain useful.

## Rollback

App: revert SH-07…09 commits. Vercel: redeploy prior deployment ID before OG landing change.
