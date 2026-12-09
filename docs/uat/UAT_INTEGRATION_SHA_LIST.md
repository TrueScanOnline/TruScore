# UAT integration list

Living list of intended changes for the next UAT build. Each row is one accepted commit. The integration branch is `wave5/score-experience-20261008`.

| Change | SHA | On integration branch |
| --- | --- | --- |
| Packet Claims: empty-state sentence, and the information icon opens the packet-claims explanation | `d9189fa9415054af267cc456a0c2ebdfdc29d7b5` | yes |
| Product Origins: empty-state sentence, and the information icon opens the product-origins explanation | `5c3ca64817867c792741720c9f84a22100722a82` | yes |
| Product Origins entry: statement, country, and one percentage before the pack wording, with a live reading | `28856e4bdf3e61cf52f9783a6e836301df4f03d2` | yes |
| Product Origins card: place panel for the country, details, confidence, and empty state | `34534b8f45c2fc435770e879a79f041b4335a810` | yes |
| Product Origins card: larger centred country flag, and confidence colour only when an origin is shown | `ce95836493e258f825abd937c2cbbcfff456ff2d` | yes |
| Product Origins card: flag and country stay on one line inside the place panel | `69a08ecfeef69f2e3bb15ac724cd461dcf40c497` | yes |
| Product Origins entry: Country heading matches Origin statement, the live sentence is quoted, and pack wording shows on the card | `169a7b72fba7025af10833d0555c3fca04b0fd0b` | yes |
| Product Origins card: each entry keeps its ingredient choice, Add is hidden once a country is shown, and Limited confidence opens its explanation | `a1a2d5b198dea93993323f4c1972c7cd45bae067` | yes |
| Product Origins limited confidence popup: community verification sentence | `6a68b3b77e7415d330435d06e9e9e7f4b0a35959` | yes |
| Packet Claims: a removed certification badge no longer stays on the card, so the empty sentence can show | `c7ba7000812c68613385ab8f5161235f349f6134` | yes |
| Packet Claims: displayed claims sit left in the light green panel, at the Product Origins country size | `1802b01816eb804ed3363b833542d4af22340d8e` | yes |
| Packet Claims: every claim label stays on one line at the same size, and does not grow past the current card text | `30b8378e71ca62e242a3b0e23f13faf572f07df7` | yes |
| Packet Claims: label size follows the longest claim so the full wording fits on one line | `5e5e9305a27be4f2a3f110773ba0494431a65052` | yes |
| Packet Claims: a claim shown on the card is listed in Change packet information for change or remove | `71feca22beb829131fa444174e6778fca847e8af` | yes |
| Packet Claims: removing a source claim is stored so the card and the next scan stay the same | `efab64bedb7b17b14ba4c9a338617208a9705b01` | yes |
| Product hero: photo beside the name on the mint card, with the curled corner | `e3012ee36ab76c9ae461f30a1be328b749bdd68f` | yes |
| Share card plus founder UAT builds: iOS 62, Android 36. Resolve with `git rev-parse wave5-founder-uat-20261021` | `wave5-founder-uat-20261021` | yes |
| Buildable founder tip: certification JSON kept in the EAS archive. Resolve with `git rev-parse wave5-founder-builds-20261021` | `wave5-founder-builds-20261021` | yes |
| Wave 5 UI complete for founder phone UAT. Resolve with `git rev-parse wave5-ui-complete-20261101` | `3add88c0389275b9de156787fa203a405ebd8cbe` | yes |
| Founder phone builds after Wave 5 UI: iOS 63, Android 37. Resolve with `git rev-parse wave5-founder-builds-20261101` | `wave5-founder-builds-20261101` | yes |
| FM-01 NOVA 3 preserved-food icon (branch `build/w5-founders-native-20261114`) | `f5ec00163ab2dbdbf90feacd008bad4dd3db2899` | on `build/w5-founders-native-20261114` |
| FM-02 score-pillar Add-only for missing evidence (same branch) | `294b6fda83ccee63d90d84287b29ea599dae4220` | on `build/w5-founders-native-20261114` |
| FM-03 Claims packet-absence pillar entry (same branch) | `9b81e6ee840b902883e97940f2a079cb01e1dd6f` | on `build/w5-founders-native-20261114` |
| FM-03R photo-free Claims absence attestation (implementation) | `7e1f59c461254c0b059582e616968d6830fa2a57` | on `build/w5-founders-native-20261114` |
| FM-03R attestation tests | `d9c2e14852cf4de594deeb391662a35fdbc95b95` | on `build/w5-founders-native-20261114` |
| FM-03R Claims absence UI typecheck fix | `532c1c82960cc16f18c06355713b4a371f511e86` | on `build/w5-founders-native-20261114` |
| FM-01/02/03/03R founder evidence record `docs/uat/FOUNDER_MODIFICATIONS_20261115.md` | see HEAD after evidence commit on `build/w5-founders-native-20261114` | on `build/w5-founders-native-20261114` |

## Active baseline from 3 December 2026: `restart/w5-unified-live-dev-20261203`

Source and runtime record: `docs/uat/RVEEL_W5_UNIFIED_LIVE_DEV_BASELINE_20261203.md`. Ancestry is B0 `c113ce6`, then B1 `87ace50`, then the rows below. The Account Tab (`108aa18`) is excluded.

| Change | SHA | On `restart/w5-unified-live-dev-20261203` |
| --- | --- | --- |
| FM-01 NOVA 3 jar lid-off pictogram | `c9816ea753d773e7aff3c74885dba3e517ebbe20` | yes (in B1) |
| B1 pre-Account restoration point | `87ace5056b28a2e3bd572fdaa0d61815e8f7b88a` | yes |
| FC-01 Claims pillar Add packet claims wording | `848a9c6e2a6d657a9d3500cb808ebb4e6f80cd7b` | yes |
| FC-03 branded contribution modal without bottom sheet | `4861263c28ea859f3cedf4087ab540178367b135` | yes |
| Contribution: surface authority policy rejection reasons | `f992a18a7be8ff91ff7acb0c2366c21ac69cbba3` | yes |
| NOVA 3 comment and handoff ordering test | `9de41bd286e3e2f6c0b1d4460837be1900557fb1` | yes |
| Founder contributor allowlist for MVP input pathways | `a2814bedde3794b8385f8a30a8c5733a36dcd5c5` | yes |

## Account tab MVP from 7 December 2026: `feat/w5-account-tab-mvp-20261207`

Record: `docs/uat/account/ACCOUNT_MVP_LOCK_AND_ACCEPTANCE_20261207.md`. Not merged into the integration branch; awaiting founder review.

| Change | SHA | On `feat/w5-account-tab-mvp-20261207` |
| --- | --- | --- |
| Account MVP (final Account SHA before refinement) | `671c15db2d25bb2c7f38c59831e77d88064f6f96` | yes |
| ACCOUNT-UX-02 pre-polish point (tag `preserve/account-mvp-pre-polish-20261207`) | `dbdb01edad536b7113f0a9345e305257bcfd04f3` | yes |
| ACCOUNT-UX-02 shared Account components | `e86dd8d6a19745ed9294dcda09eb470506f149ec` | yes |
| ACCOUNT-UX-02 Home, Preferences, Help, About refinement | `8d123c5fdddd2be33636839907de51a3ea6e0b4a` | yes |

## Search 2.0 from 7 December 2026: `feat/w5-search2-mvp-20261207`

Record: `docs/uat/search2/SEARCH2_MASTER_IMPLEMENTATION_AND_ACCEPTANCE_20261207.md`. Branched from `0d6096a45023acfa81cb67c3443730aebcb39841` (tag `preserve/pre-search2-mvp-20261207`). Not merged into the Account branch, the baseline or the integration branch; awaiting founder review. No native build and no backend deployment.

| Change | SHA | On `feat/w5-search2-mvp-20261207` |
| --- | --- | --- |
| Search 2.0 engine, filters and consumer UI | `3db6a3d6f60946c31d5b0bdbf391137e22e1bad9` | yes |
| Search home scroll reset after list changes | `21f56d9603420960b651675ccaf217e5ec9ba523` | yes |
| Approved Search 2.0 checkpoint (tag `approved/search2-mvp-20261207`) | `180c863cdc19b592f57e92b8b2a7cd86809c9296` | yes |

## History 2.0 from 7 December 2026: `feat/w5-history2-mvp-20261207`

Record: `docs/uat/history2/HISTORY2_MASTER_IMPLEMENTATION_AND_ACCEPTANCE_20261207.md`. Branched from tag `approved/search2-mvp-20261207` (`180c863cdc19b592f57e92b8b2a7cd86809c9296`). **Not merged into the UAT integration branch**, the Search branch, the Account branch or the baseline; awaiting founder review. No native build and no backend deployment.

| Change | SHA | On `feat/w5-history2-mvp-20261207` |
| --- | --- | --- |
| History 2.0 screen, row, view logic, store removal and serialised writes, tests | `feafd7afac4eb2168ab198e4ec19e45edb82032c` | yes |

## No Product Found 2.0 from 8 December 2026: `feat/w5-no-product-found2-20261208`

Record: `docs/uat/no-product-found2/NO_PRODUCT_FOUND2_MASTER_ACCEPTANCE_20261208.md`. Branched from `preserve/pre-no-product-found2-20261208` (`a2ebb4ae5e1f5099f919246e3165153dcaf21901`) after Favs 2.1 approval. **NOT MERGED** into the UAT integration branch or any other branch. No native build and no backend deployment. Favs / Search / History / Account / first-run tags preserved.

| Change | SHA | On `feat/w5-no-product-found2-20261208` |
| --- | --- | --- |
| No Product Found 2.0 recovery redesign + Result wiring | `beebb33923c0ea631dd84ccc0192739000de4b5c` | yes |
| No Product Found 2.0 acceptance record and Pixel evidence | _9f532c2c77f5191abe9ff0f4e71561f5842c20bf_ | yes |

## Native Product Intake (NPF 3.0) from 8 December 2026: `feat/w5-native-product-intake-20261208`

Record: `docs/uat/native-product-intake/NATIVE_PRODUCT_INTAKE_MASTER_ACCEPTANCE_20261208.md`. Branched from `preserve/npf2-pre-native-intake-20261208` (`856e668dfc5d92d37884d427a9a9ed8da2a5942b`). **Architecture: RED (candidate intake only).** **NOT MERGED** into the UAT integration branch or any other branch. Public feature gate OFF. No production backend deploy. UAT `/api/product-intake` not yet deployed (404) — live UAT receipt blocked until non-production deploy + `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1`.

| Change | SHA | On `feat/w5-native-product-intake-20261208` |
| --- | --- | --- |
| Native product-intake client, segregated API, celebration, docs, Pixel evidence | `b341554af14b7343ac0ecf5cd2d807d62da751da` | yes |
| Recovery CTA opens existing PacketContributionModal (ingredients open correction) | `88160ab9e303743d60d3df7d92d0075d6cc9af9f` | yes |
| Unknown-product mode in PacketContributionModal + candidate-intake submit + unverified preview (AMBER) | `1482cb9ee90e9b3f8abbb5c4f39328adce78048b` | yes (this branch; **NOT** on UAT integration) |
| Server product-intake: four mandatory fields + idempotent client binding (AMBER; UAT deploy pending) | `0562db5d184b8a0bf88978a0f41629972de4320b` | yes (this branch; **NOT** on UAT integration) |
| Authorised post-receipt EA + OFF handoff (RED; UAT only) | `31971d7` / `c8193cd` / `73092a4` / `718b71a` | yes (this branch; **NOT** on UAT integration) |
| Fail-closed OFF live-write allowlist on every outbound transport | `435114e06d9946248f70e3ce51d206d7ea021a9f` | yes (this branch; **NOT** on UAT integration; production gate OFF) |
| Arm pending_unconfigured OFF rows + OFF photo read-back; live product `516095099046` | `fdf39c7` / `4720dec` | yes (this branch; **NOT** on UAT integration; allowlist removed after write) |

## NPF 4.0 Instruction 003 from 10 December 2026: `feat/w5-npf4-governed-publication-20261210`

Record: `docs/uat/native-product-intake/NPF4_INSTRUCTION_003_P0_BASELINE_20261210.md`.
Branched from preserve tag `preserve/npf3-final-pre-npf4-20261210`
(`e7fe9a838452cd57f823fe31211ad9e8c385c9fb`). **NOT MERGED** into the UAT
integration branch. Public OFF writes remain blocked; no backend deployment or native
build is recorded by this implementation package.

| Change | SHA | On UAT integration branch |
| --- | --- | --- |
| Instruction 003 P0 preserve baseline and original-worktree inventory | `cea7d1bb83732118f2962ef20b2a69f2b1f5e158` | no |
| Secure submission context, all-photo evidence storage, idempotent fingerprint replay, and NPF-VP-0 gates | `82d5d63ed9293a42ab92ba979733f535e3c707c6` | no |
| Fenced GTIN reservation, independent publication jobs, and staging-only OFF transports | `ad4125e5090402f0f8e5a7b78ef3f4b777537f07` | no |
| P6 authorization STOP, consumer lifecycle status, approved receipt copy, and focused NPF4 tests | `a0380346f5712696680353f8c0f2a902e2a12a4c` | no |

## Favourites 2.0 / 2.1 from 8 December 2026: `feat/w5-favourites2-mvp-20261208`

Record: `docs/uat/favourites2/FAVOURITES2_MASTER_IMPLEMENTATION_AND_ACCEPTANCE_20261208.md`. Branched from tag `approved/first-run-experience-mvp-20261208` (`ccd60bd4dee8aff3d27c801478c315ad5b7295af`). Pre-2.1 preserve tag: `preserve/favourites2-pre-visual-sort-20261208` → `d57a60b48c4bbaa55ca33b386b84fdf0780efb42`. **Approved** via `approved/favourites2-1-mvp-20261208` → `93823364eab79f86e41baab86008f91d3e3275f0`. **NOT MERGED** into the UAT integration branch or any other branch. No native build and no backend deployment. Previous recovery tags preserved.

| Change | SHA | On `feat/w5-favourites2-mvp-20261208` |
| --- | --- | --- |
| Favourites 2.0 store integrity, lists, shopping, notes and consumer UI | `37e2528b999fdf97cadf563b41c3d8099ac0bc6d` | yes |
| Avoid Open pillar-name leak in Favs accessibility label | `1a0b989b3ad988ca91dc361b1d63724ce39dfbb6` | yes |
| Favourites 2.0 acceptance record, Pixel 5 evidence and SHA list | `13ba138f34df141eda4d3ee5d59dd4788c95c74b` | yes |
| Docs: fill Favourites 2.0 closure SHAs | `d57a60b48c4bbaa55ca33b386b84fdf0780efb42` | yes |
| Favourites 2.1 floating modals, advanced sort, publication-safe cards | `62a66b83d947d41d7a7497657f764ece6de22700` | yes |
| Favourites 2.1 acceptance record, Pixel 5 evidence and SHA list | `20d1d9ff2bfad0e38f00a1533ba5637ab18342c3` | yes |
| Docs: fill Favourites 2.1 closure SHAs | `bc1e002c3146e276f8c2429c784623ced9e8c062` | yes |
| Favourites 2.1 settled overall-sort publication safety (approval lock) | `93823364eab79f86e41baab86008f91d3e3275f0` | yes |

## First-run experience, contribution UX and unknown-product recovery from 7 December 2026: `feat/w5-first-run-experience-20261207`

Record: `docs/uat/first-run/FIRST_RUN_CONTRIBUTION_UNKNOWN_MASTER_ACCEPTANCE_20261207.md`. Branched from tag `approved/history2-mvp-20261207` (`4e5f6601389cc247545fb159cbf00f417d9a77e7`). **Not merged into the UAT integration branch** or any other branch; awaiting founder review. No native build and no backend deployment. `EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION` stays off in store builds.

| Change | SHA | On `feat/w5-first-run-experience-20261207` |
| --- | --- | --- |
| Welcome, then mandatory legal acceptance, then the app; interactive tour and replay | `5b33e1f5f26c2f19216d908cd50e7be89c41a010` | yes |
| Result: four distinct no-product states; unknown-product manual button retired | `45aef1a3465e879ed00d0af63f57600670766846` | yes |
| Contribution: Provide information, Review, Submit presentation | `e2c84ae086be6a63f3f5b557aa7dcce5e9ede11d` | yes |
| Tour: settle-then-measure, unclipped card, Enter Manually copy, "Guided tour" section | `6f0c2f12d3fb13b09077ef39f308beff2ec9c070` | yes |
| Onboarding: Android back on the legal step returns to the welcome | `6087e9218b37679ba7cfd9ec7991ffa732614f77` | yes |
| Acceptance record, Pixel 5 evidence and SHA list (pre-closure checkpoint `preserve/first-run-pre-acceptance-20261208`) | `194dac1a8b8f6e14679ac95ab1b56ee520bc6667` | yes |
| Tour: pause for Enter Manually and contribution modals; Share demonstration-only copy | `fd0bf24cb0cacc787e57f08f2e546be0315b9eb2` | yes |
| Docs: original 17-item acceptance closure and new Pixel 5 evidence | `15ab5d32c770dc72ed229da3c5533109709251ae` | yes |
| Docs: fill first-run closure SHAs in the integration list | `2589ecc22d75a7df9c490e83454eee5bca15443a` | yes |

## Founder feature restoration from 3 December 2026: `fix/w5-restore-founder-features-20261203`

Branched from `7b8a39f00cc0a93712c24c536fce4196830ded7c` (unified live development baseline). Tag `w5-restore-founder-features-20261203`. Not merged into the baseline or the integration branch; awaiting external review. No native build was made from this branch.

| Change | SHA | On `fix/w5-restore-founder-features-20261203` |
| --- | --- | --- |
| Contribution: a lost submit response is replayed once with the same key, and the authority refusal reason reaches the consumer notice | `787c2ddfba821a6100b870e83eef46ed3e681e45` | yes |
| Community Agreement: Agree eligibility is separate from Correct availability (from `31e7e44`) | `093a3584e6282ade7838b087072202a5967f5388` | yes |
| Share: Packet Claims share card (from `31e7e44`) | `ec9682f8918b60b26db6bd5006ff5f4635f42d5d` | yes |
| Claims: an admitted FM-03R absence attestation celebrates once | `e8808123dd180af502809da27aa07d45cd72d953` | yes |
| Evidence Authority: the cached contributor credential is scoped to its issuing authority | `f14e10006a6022c43bf315c9a179b013c3c31a26` | yes |
| Evidence Authority: a send carries only the reviewed batch, and outbox rows retry only at their own authority | `9335e81fa13a159a7204287ef01f4a3b4a37f3d8` | yes |
| Evidence Authority: a device updated from an unscoped build keeps its contributor identity when the authority accepts it | `6ca21b6c3f0ed3a230edeff929108e6954d5bedc` | yes |
| Test: the unsent batch retry control re-proved with the in-send 5xx replay | `5b2453ba502e7f0371f249ee8da837ef1dfdf1fa` | yes |

Server-side change outside Git: production `RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST` gained the emulator founder contributor `rveel_808e9d6833967723` (two existing ids kept), and the production deployment was redeployed from the same source (`dpl_8bxggwJwdM1mpGxPDd4A3AunRpXi` to `truscoreapi-621wi7f18`). Nothing was added to any `EXPO_PUBLIC_*` value.
