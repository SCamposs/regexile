# Regression review for PoE2 1.0

12 December 2026 · Windows x64 · local branch `codex/poe2-1-0` · baseline `620fa99`. The [original capability and source matrix](validation.md) covers account access, Atlas, datasets, installation and hosting. This round used isolated test databases and headless Chromium. No imported character or result here belongs to the player.

## Evidence by workflow

| Scope | Observed defect and product change | Check and remaining limit |
| --- | --- | --- |
| §1–4 | Rechecked the official [patch list](https://pathofexile2.com/community/patch-notes) including [Hotfix 4](https://pathofexile2.com/community/post/2895) and [5](https://pathofexile2.com/community/post/2941). The changes do not supply new Tablet text evidence. | The English dataset stays at RePoE 1.0.0.2.4. The engine stays at PoB2 0.25.0. The newer fixes have no blanket compatibility claim. |
| §6 | The Ritual Rare search matched the rarity header. A Pack Size search accepted an unrelated speed line. Replaced loose matches, rejected multiple item headers, preserved search and favorites on Back. Added clause feedback and review on preset import. | [Regex audit](regex.md), `tests/core/regex*.test.ts`, headless keyboard, exact copy and JSON import. Check 250 characters and Waystone syntax manually in the English game. |
| §7, 12 | Three suffixes could satisfy the planner. A second Waystone could crash the editor. Check the base, item identity, affix groups, ranges and slot budget before crediting requirements. Repeat a setup without carrying counts or sales. Preserve historical exchange evidence and unknown costs. | [Farms](farms.md), [economy](economy.md), `tests/farms`, `tests/economy`, `tests/e2e/farm.spec.ts`. No live profitability or automatic Atlas inference. |
| §8–9 | Invalid or ignored native allocations, skill inputs and levels produced misleading numbers. Confirm the loaded context before reporting a result. Prevent impossible paired slots. Flag combinations requiring character effects. Show unparsed input, separate item level from level and attribute requirements, preserve unknown socket counts. | [PoB2](pob.md), [slot checks](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/ItemsTab.lua#L2650), [requirements](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.25.0/src/Classes/Item.lua#L814), `tests/core/gear.test.ts`, `tests/engine`. A recognized item does not guarantee full equip eligibility. |
| §5, 10, 15 | Private reads sent raw imports even when unused. Limit response fields by view, separate browsing from activation, retain a plan draft through refresh and offer a new proposal on conflict. Check individual strings and decoded XML for known credential patterns. | [MCP](mcp.md), `tests/storage`, `tests/mcp`, headless web → HTTP → web. Private notes and imported files still need review before sharing. |
| §11 | New item IDs could resolve previously missing equipment or jewel links. Reserve referenced IDs during XML export. Distinguish unresolved assignment references from allocated passives and inspect selected weapon sets on the tree. | `tests/pob`, `get_context` over HTTP, schema checks. The .build planner still omits unsupported weapon 3 passive assignments. No testing inside the game. |
| §13–14 | Shorter build header, named skill alongside group label, inspectable configuration, aligned changes with signed values, separate mobile measurements and candidate paging. | Production Playwright with Axe, keyboard, virtual touch, focus restoration, alternate widths and reduced motion. No claim of manual screen reader acceptance. |

## Checkpoints

1. Baseline on the prior build passed 41 tests and seven browser journeys. Public routes had zero horizontal document overflow. Prior test screenshots and metrics are preserved in the ignored local folder `.local/phase2/baseline`.
2. Reproduced false positives and incomplete selection handling. The gear regression file initially failed all three cases. A fourth failing case covered a crossbow retaining an incompatible shield. The pinned engine confirmed the two-slot change on a synthetic level 44 Ice Shot Deadeye. Life moved from 669 to 706, fire resistance from −33 to −42 and cold resistance from −38 to −21. Average hit was unavailable. The declared additive example of 80 → 71 is separate from the engine calculation.
3. Independent read-only review found the duplicate Waystone exception, final hand conflicts, unresolved assignment IDs, loss of drafts across snapshots, multiline header scan cost and full-length attribute names. Added direct regressions and covered preserved unsaved inputs, recalculation and concurrent MCP changes in the browser. Closed dialogs retain their own form state, so the preset test scopes its upload to the open dialog.
4. Storage schema v2 stays in place. Direct impact revision 2 is recalculated and checked on restore. Older impact records stay intact in private backups. Review a historical proposal with **Review & edit**, compare its swaps and update it to use the current checks. Historical figures are withheld from current comparisons and chat exports. Existing farm recipes stay frozen until the user updates them.

## Local measurements

For two snapshots from `ice-shot.xml` and `ice-upgrade.xml` with fixture file stems as names and explicit selections, JSON UTF-8 body sizes before compression fell from 49,335 to 661 bytes in the build listing and to 99 bytes for the empty Ritual session view. The selected Ice Shot model fell from 46,219 to 15,702 bytes. These measure `workspaceView` and `buildView` against the original data structures, excluding the HTTP envelope. Duplicating a snapshot still retrieves its source and backup still includes every original.

The bounded workbench check for 16,384 newlines and minimum Pack Size 25 took 948 ms before and under 1 ms after limiting header whitespace to the current line on this host. The [search benchmark](regex.md) covers normal queries. These local microbenchmarks have no field-performance guarantee.

The production browser measurement uses three fresh 1440×900 navigations per route with no throttling. The same script also checked 320, 390, 768, 1024 and 1920 px. No document overflow occurred at any of those widths.

| Route | Script bodies, bytes | HTML, bytes | Median FCP, ms | Median load, ms |
| --- | ---: | ---: | ---: | ---: |
| Maps | 215,149 → 216,323 | 13,404 → 13,616 | 140 → 148 | 150 → 201 |
| Ritual | 212,731 → 213,801 | 15,148 → 15,202 | 144 → 164 | 133 → 187 |

Script bodies grew by 1,174 bytes on Maps and 1,070 on Ritual. The public page timings were slower in this local sample. The prior run of the same final production build measured 169 ms and 189 ms median load respectively. These small samples cannot isolate a cause. The improvement in private response size and search time does not establish faster full-page loads. Keep the public bundle and navigation timings under review.

## Release checks

Follow [local setup and verification](../README.md). On this machine the pinned datasets, compiler and Windows worker were available.

| Command | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed, 23 static pages generated. The public build shell contains no user records. |
| `npm run check:content`, `npm run audit:tablets` | 56 entries and four guides. 57 clauses, 1,120 variants, 32 negative headers, 13 combinations, six retired entries. |
| `node --import tsx src/domain/farms/extract.ts` | Verified the pinned hashes and the checked-in projection of 86 affixes across eight bases. |
| `npm test` | 74 passed, zero skipped, including the worker, restart, migration, concurrent writes, auth, owner isolation, STDIO and HTTP. |
| `npm run test:engine` | Two native smoke tests passed with the pinned engine, using XML and synthetic English item text. |
| `$env:REGEXILE_CHECK_ENGINE='1'` then `npm run test:e2e -- --reporter=list` | Nine passed on headless Chromium. The browser run includes the real calculation and MCP write, a preserved plan draft, read-only snapshot navigation, a repeat setup and the duplicate Waystone case. |
| Readiness | Loopback Maps and Builds returned HTTP 200. Unauthenticated web workspace and MCP requests returned 401 with private, no-store caching. No hosted service was connected. |

Inspect the generated local references in `.local/phase2/verified` alongside `.local/phase2/baseline`. The browser tests regenerate the current samples under `.local/evidence/after`. The tree and farm captures are positioned below the sticky search bar. A 320px check exposed an off-screen changes column in the first draft. Shorter headers now fit all four columns for the test build. The browser tests exercise keyboard and touch in isolated profiles. Actual game behavior, screen reader use, economic performance, hosted OAuth and remote ChatGPT installation remain unverified.
