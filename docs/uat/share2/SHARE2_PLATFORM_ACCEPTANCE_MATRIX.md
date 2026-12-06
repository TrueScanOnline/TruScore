# SHARE 2.0 — Platform Acceptance Matrix

**Release ID:** `SHARE2-CANDIDATE-20261207`  
Legend: **SUPPORTED** · **PARTIAL** · **FALLBACK** · **NOT TESTED** · **VERIFIED**

| Destination | Link in payload | Image | Combined | Classification | Device evidence 2026-12-07 |
|---|---|---|---|---|---|
| WhatsApp | Yes (text URL) | Optional | Prefer text+URL | PARTIAL (code) | NOT TESTED receive |
| SMS / Messages | Yes | No | Text+URL | PARTIAL (code) | NOT TESTED receive |
| Native / More Apps | Yes | Via sheet | Depends | FALLBACK | Emulator sheet available |
| Email | Via OS | Via OS | Depends | FALLBACK | NOT TESTED |
| Microsoft Teams | Via OS | Via OS | Depends | FALLBACK | NOT TESTED |
| Facebook | URL sharer | No reliable PNG | URL + OG | PARTIAL | NOT TESTED post |
| X | Text+URL | No | Text+URL | PARTIAL | NOT TESTED post |
| Instagram | Clipboard only | PNG | No reliable combined | PARTIAL | NOT TESTED |
| Snapchat | Clipboard only | PNG | No | PARTIAL | NOT TESTED |
| TikTok | Clipboard only | PNG | No | PARTIAL | NOT TESTED |
| Copy Link | Yes | No | N/A | SUPPORTED (sender) | Emulator UI present |
| Share Card Image | No auto link | PNG | Image only | PARTIAL | Emulator UI present |
| Android App Links | HTTPS → app | N/A | N/A | VERIFIED (signed emu) | `sh03-https-deeplink-result.png` |
| iOS Universal Links | HTTPS → app | N/A | N/A | NOT TESTED | External |

**SH-06:** No Instagram/Snap/TikTok SDK this tranche.
