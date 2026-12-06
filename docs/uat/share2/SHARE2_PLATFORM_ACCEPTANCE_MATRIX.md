# SHARE 2.0 — Platform Acceptance Matrix

Legend: **SUPPORTED** · **PARTIAL** · **FALLBACK** · **NOT TESTED**

| Destination | Link in payload | Image | Combined | Classification | Notes |
|---|---|---|---|---|---|
| WhatsApp | Yes (text URL) | Optional | Prefer text+URL | PARTIAL → target SUPPORTED | Unit-tested text path; device QA pending |
| SMS / Messages | Yes | No | Text+URL | PARTIAL → target SUPPORTED | Device QA pending |
| Native / More Apps | Yes | Via sheet | Depends on target | FALLBACK | Teams/email via OS |
| Email | Via OS | Via OS | Depends | FALLBACK | No dedicated tile |
| Microsoft Teams | Via OS | Via OS | Depends | FALLBACK | No custom scheme claim |
| Facebook | URL sharer | No reliable local PNG | URL + OG | PARTIAL | OG = teaser (no scores) |
| X | Text+URL | No | Text+URL | PARTIAL | Char trim |
| Instagram | Clipboard only today | PNG | No reliable combined | PARTIAL | Do not claim clickable link in Stories |
| Snapchat | Clipboard only | PNG | No | PARTIAL | No real Creative Kit yet |
| TikTok | Clipboard only | PNG | No | PARTIAL | No Share Kit yet |
| Copy Link | Yes | No | N/A | SUPPORTED (sender) | Not recipient delivery |
| Share as Image | No | PNG | Image only | PARTIAL | Honest toast required |

## Device evidence columns (2026-12-07)

| Destination | Emulator | Physical Android | Signed Android | iOS sim | TestFlight |
|---|---|---|---|---|---|
| WhatsApp | NOT TESTED | NOT TESTED | NOT TESTED | N/A | NOT TESTED |
| SMS / Messages | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Native sheet | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Copy Link | Unit path | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Share Image | Unit path | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |
| Instagram / Snap / TikTok | Honest PARTIAL UI | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED |

**SH-06 decision:** No Instagram/Snap/TikTok SDK integration in this tranche. Native/image fallbacks remain; do not advertise clickable links on those destinations.

Device columns remain **NOT TESTED** until real receiving-device screenshots are attached under `docs/uat/share2/evidence/`.
