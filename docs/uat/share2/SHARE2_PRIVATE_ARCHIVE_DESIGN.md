# SHARE 2.0 — Private Share Representation Archive (design only)

**Status:** DESIGNED — **not activated**  
**Architecture:** AMBER (new private storage; not Evidence Authority)  
**Release id:** SHARE2-CANDIDATE-20261207

## Why this is separate

The on-device AsyncStorage ring (max 200 records) is:

- Not tamper-evident
- Not durable across reinstall/device loss
- Not an access-controlled legal archive
- Not suitable for indefinite retention

## Proposed private archive (requires privacy/legal authorisation before build-out)

| Concern | Design |
|---|---|
| Storage | Private object store (encrypted at rest); region reviewed for NZ/AU |
| Objects | Optional PNG bytes + JSON metadata (`share2.representation.v1`) |
| Access | Admin-only IAM; audited retrieval; no public enumeration |
| Retention | Purpose-limited default (e.g. 24 months) + documented deletion |
| Legal hold | Separate hold flag preventing deletion until released |
| Hash | SHA-256 of retained bytes only when bytes are actually stored |
| Separation | Operational audit ≠ marketing analytics |
| Forbidden | Recipient contact capture; indefinite blanket retention; EA mutation |

## Activation gate

Do **not** implement production collection or indefinite retention without founder + privacy/legal authorisation. Until then, `image_bytes_retained=false` and related identity fields remain explicit nulls.
