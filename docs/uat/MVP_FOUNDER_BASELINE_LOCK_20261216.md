# Rveel MVP founder acceptance — permanent baseline lock

**Instruction 028**

## Canonical development baseline

| Reference | Value |
|-----------|-------|
| Canonical branch | `release/mvp-founder-acceptance` |
| Permanent annotated tag | `rveel-mvp-founder-baseline-20261216` |
| Locked source SHA | Identical to branch HEAD and this tag (verify with `git rev-parse HEAD` / `git rev-parse rveel-mvp-founder-baseline-20261216^{}`) |
| Accepted RC source preserved | `efeb360fb59ae7a4a997564ae860fd800c6da2ba` |
| Documentation stamp preserved | `8775299278222dbb9187ff58540b17aeb4458891` |
| Prior protected lineage | `1057d3028f5e774ac8f1a6c8abfd87aa9d664959`, `a2123f7c4df2451170655aedb91424221b89f33b` |

## iOS build numbering

| Item | Value |
|------|-------|
| Last successful uploaded iOS build | **64** (`uat-founders-ios`, EAS `2667c58d-2871-41db-846c-af1b1cc62579`) |
| New build number | **65** (exactly last successful + 1; 65 unused in EAS finished history) |
| Profile | `npf4-rc-founders-ios` |
| Marketing version | `10.0.0` (unchanged) |
| Bundle / ASC app | existing · `ascAppId` `6755704230` |
| Backend | `https://truscoreapi-npf4-uat.vercel.app` |
| Authority | UAT |
| Guided contribution | ON |
| Community Agreements | ON |
| Public OFF writes | OFF |

## Permanent development discipline

- All future development originates from `release/mvp-founder-acceptance`.
- Each development begins from an explicitly recorded SHA.
- Tag `rveel-mvp-founder-baseline-20261216` is **immutable** — never move, overwrite, or force-update.
- Historical feature branches remain recovery references only.
- Founder approval and independent verification remain mandatory.

## What this baseline preserves

Wave 5 score experience, NPF4 governed intake/publication, four-pillar contribution consistency, Community Agreements, Product/Parent Chaining, Signals, scoring/Confidence/Rateability methodologies, and founder-approved consumer surfaces — without cherry-pick reconstruction.
