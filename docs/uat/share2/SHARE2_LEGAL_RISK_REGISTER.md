# SHARE 2.0 — Legal / Privacy / Security Risk Register

| Risk ID | Topic | Classification | Control in SHARE 2.0 | Status |
|---|---|---|---|---|
| LR-01 | Publishing scores on public web | RED if bypassed | Keep teaser score withhold; fail-closed preview API | PRESERVED |
| LR-02 | Stale share image vs current assessment | High | Dated “as at” label on card; teaser stale-note | IMPLEMENTED (local) |
| LR-03 | Unsupported safety/health claims in share copy | High | Review ShareContentBuilder / captions; remove overclaim | IMPLEMENTED (copy soften) |
| LR-04 | Certification / brand logo misuse | Medium | Use only governed marks already on Result share cards | PRESERVED |
| LR-05 | OFF image licensing on landing | Medium | Continue OFF-sourced product images with existing attribution model | PRESERVED |
| LR-06 | Recipient PII collection | High | No contact book / recipient phone capture | PRESERVED |
| LR-07 | Server auto-messaging contacts | High | Not implemented; forbidden | PRESERVED |
| LR-08 | Claiming exact delivered third-party message | High | Record only Rveel-generated representation; image_bytes_retained=false by default | IMPLEMENTED (schema) |
| LR-09 | Analytics overclaim (sheet open = share) | Medium | Honest event names + limitations | IMPLEMENTED (shareFunnelTelemetry) |
| LR-10 | Indefinite PII retention | High | Local analytics capped (500); representation ring 200; no recipient PII | IMPLEMENTED (local caps) |
| LR-11 | Unescaped user note in HTML/OG | High | Escape HTML; do not put free-text notes in OG | PRESERVED / VERIFY |
| LR-12 | App Store availability misrepresentation | Medium | “Coming…” until real App Store ID | PRESERVED |

NZ fair-trading / privacy: treat share cards and landing copy as commercial communications under sender control. Escalate counsel review before public store release of SHARE 2.0 analytics retention or image byte archives.
