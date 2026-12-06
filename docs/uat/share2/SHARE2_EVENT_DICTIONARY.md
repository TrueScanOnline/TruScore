# SHARE 2.0 — Event Dictionary

Schema version: `share2.events.v1`  
Privacy: no recipient contacts, no bearer tokens, no private contributor IDs in public URLs.

| Event | Trigger | Source | Required properties | Accuracy | Limitation |
|---|---|---|---|---|---|
| `share_preview_opened` | ShareModal becomes visible | App | share_id, barcode, share_context, ts | High | Not a share |
| `share_intent_selected` | Primary/secondary/platform action chosen | App | share_id, intent (`link`\|`image`\|`copy`\|`platform`), platform? | High | Intent only |
| `share_payload_prepared` | Caption/URL/image URI ready | App | share_id, has_url, has_image, caption_bytes | High | Not delivered |
| `share_handoff_started` | OS/app share API invoked | App | share_id, channel | Medium | OS may cancel |
| `share_handoff_returned` | Share API returns | App | share_id, outcome (`shared`\|`dismissed`\|`failed`) | Medium | Not proof of send |
| `share_link_copied` | Copy product link succeeds | App | share_id, barcode | High | Sender clipboard only |
| `share_web_landing_requested` | Vercel barcode route hit | Backend | barcode, ctx?, src?, ua_class | Medium | Includes crawlers |
| `share_web_landing_viewed` | Human-classified page view | Backend | barcode, attribution_id? | Low–Medium | Heuristic UA |
| `share_web_open_app_clicked` | Open in Rveel CTA | Backend/JS | barcode | Medium | Click ≠ open |
| `share_web_store_clicked` | Store CTA | Backend/JS | barcode, store | Medium | Click ≠ install |
| `share_app_deep_link_received` | App receives barcode URL | App | barcode, ctx?, src?, cold_start | High | Scheme vs App Link |
| `share_product_result_loaded` | Result shows shared barcode | App | barcode, attributed | High | |
| `share_product_result_failed` | Lookup fails | App | barcode, reason | High | |
| `share_first_open_attributed` | First Result after inbound store | App | barcode, attribution_id | Low until deferred DL | Often unavailable |
| `share_representation_recorded` | As-shared record written | App/Backend | share_id, asset_sha256?, template_version | High | Not proof of third-party edit |

**Forbidden:** treating `share_handoff_returned.outcome=shared` as verified recipient delivery.
