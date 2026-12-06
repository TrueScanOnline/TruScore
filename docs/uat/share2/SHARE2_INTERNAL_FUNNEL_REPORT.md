# SHARE 2.0 — Internal funnel report skeleton

**Schema:** `share2.events.v1`  
**Rule:** Never invent delivery, install or recipient-open metrics.

| Stage | Event(s) | Denominator | Known limitation |
|---|---|---|---|
| Preview opened | `share_preview_opened` | Sessions | Not a share |
| Intent | `share_intent_selected` | Previews | Intent only |
| Payload ready | `share_payload_prepared` | Intents | Local only |
| Handoff | `share_handoff_started` / `_returned` | Payloads | OS cancel / shared ≠ delivered |
| Link copied | `share_link_copied` | Intents | Sender clipboard only |
| Landing request | `share_web_landing_requested` | Links issued (est.) | Includes crawlers |
| Landing viewed | `share_web_landing_viewed` | Requests | Heuristic human filter |
| Open app click | `share_web_open_app_clicked` | Views | Click ≠ open |
| Store click | `share_web_store_clicked` | Views | Click ≠ install |
| Deep link received | `share_app_deep_link_received` | Clicks | Signed build required |
| Result loaded | `share_product_result_loaded` | Deep links | Exact barcode verification |
| First-open attributed | `share_first_open_attributed` | Installs | Often UNSUPPORTED |

Populate counts only from recorded events after SH-05 lands in a build under test. Sample size and confidence must appear beside every rate.
