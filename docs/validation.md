# Regexile 1.0 validation record

For the second round of changes, updated patch checks, independent review and current measurements see [Phase 2](phase2.md). The original acceptance results below retain the historical baseline.

Local Windows checkout from `a13e09b`, reviewed 12 December 2026. Product text and modifier evidence are English. No game client, personal browser, production database or external account was used. The supplied goal permits local services and commits only. See [setup and walkthrough](../README.md).

## Requirements and evidence

| Goal | Result | Reproduction or remaining external check |
| --- | --- | --- |
| §1–3 | Isolated baseline, coordinated domain work and independent read-only review | Initial lint, type check and build passed. Review findings and resolutions below |
| §4, 6 | 56 catalog entries, 44 checked against Tablet data, six historical +2 entries, six pending Waystone checks | `npm run audit:tablets`, `tests/core/regex.test.ts`, clipboard E2E. Actual stash behavior remains untested |
| §5, 15 | Private shared libSQL owner records, validation, migration, backup, CAS on writes, bounded imports | `tests/storage`, `tests/core/inputs.test.ts`, `tests/mcp`, two-tab browser test. Hosted database and external identity provider require configuration |
| §7 | Four revised guides, distributed checks and saved preparation independent of map progress | `tests/farms` and `tests/e2e/farm.spec.ts`. [Source review and recipe updates](farms.md) |
| §8–9 | XML, code, public pobb.in import, linked selections, comparison, plans, shopping list, real native worker | `tests/pob`, `tests/engine`, `tests/modifiers`, `tests/e2e/flows.spec.ts`. [Engine evidence](pob.md), [tier limitations](modifiers.md) |
| §10 | 16 tools on official SDK clients over STDIO and Streamable HTTP, read/write and subject isolation | `tests/mcp` and browser-to-HTTP round trip. [Client setup](mcp.md). External ChatGPT discovery requires an authorized HTTPS endpoint |
| §11 | Versioned backup, .build projection, modified PoB2 XML, official character tree | `tests/pob/pob.test.ts`, `tests/pob/tree.test.ts`, restore tests and browser exports. In-game import still pending |
| §12 | Hourly PoE2 reference and private manual ledger with rate provenance | `tests/economy`, farm E2E and [observed digest](economy.md). No profitability or current offers inferred |
| §13–14 | On-demand inspectors, keyboard and touch, public deep links, no document overflow in measured pages | Headless Chromium, visual inspection and axe checks. A real screen reader and in-game acceptance are pending |
| §16–18 | Integrated tests, local setup, maintenance notes and separate release boundaries | 41 tests, two additional native smoke tests and seven browser tests passed. No skips in this environment |

## Compatibility and provenance

| Data | Verified route and target | Product behavior and limits |
| --- | --- | --- |
| PoE2 patch | [Official release](https://pathofexile2.com/community/post/683), [Hotfix](https://pathofexile2.com/community/post/1956), [2](https://pathofexile2.com/community/post/2301), [3](https://pathofexile2.com/community/post/2591) | The [official index](https://pathofexile2.com/community/patch-notes) ended at Hotfix 3 in phase 1. The second check includes [Hotfix 4](https://pathofexile2.com/community/post/2895) and [Hotfix 5](https://pathofexile2.com/community/post/2941). No automatic promotion of earlier strategies |
| Account | [GGG registration](https://www.pathofexile.com/developer/docs/index) and [character schema](https://www.pathofexile.com/developer/docs/reference) | GGG reports new application processing unavailable. Character and equipment endpoints support the poe2 realm and account:characters. The inventory field and stash endpoints are marked PoE1 only. No credentials requested. Use PoB2, item text and manual Atlas input |
| Passive and Atlas data | [GGG data](https://www.pathofexile.com/developer/docs/data), [official PoE2 export](https://github.com/grindinggear/poe2-skilltree-export/tree/73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18) | 5,422 searchable character nodes and 4,986 mapped sprite frames. Master and Atlas references use specific documented effects and relations. No full Atlas graph was redistributed. See [sources](../public/game-assets/SOURCES.md) |
| Item text and prices | [English RePoE data](https://github.com/repoe-fork/poe2/tree/9f756c1867074254dee86eeb2b1c000653d588ba/data), [official Exchange](https://www.pathofexile.com/developer/docs/reference) | Factual direct changes are limited to recognized lines. Partial text and local multipliers require review. A named league and completed hour are required for an economic reference |
| PoB2 and planner | [v0.25.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.25.0), [GGG .build schema](https://www.pathofexile.com/developer/docs/game) | Imported statistics are cached. Simulations use the selected context and fresh engine outputs. Weapon 3 is preserved in XML. The planner omits incompatible passive assignments and lists omissions. No automatic equipping |
| MCP | [Official protocol](https://modelcontextprotocol.io/docs), [ChatGPT](https://learn.chatgpt.com/docs/extend/mcp), [POEMCP audit](mcp.md#reproduction-and-source-review) | The shared service controls owner, scope, revision and result size. No reuse of POEMCP code. Local clients, JWT tests and server startup passed. A hosted issuer, TLS proxy and client installation were not exercised |

### Regex audit and patch maintenance

See the [private equipment review](web-equipment.md) for artwork provenance, inspection tests and outstanding deployment checks.

See the [game client and screen reader checklists](item-search-checks.md) for the current manual cases and automated coverage.

The target is configured independently of the evidence mapped by `src/content/tablet-evidence.ts`. Literal catalog clauses map to expected English mod IDs. A changed fingerprint or unsupported combination needs review. The offline audit expanded 1,120 current non-unique Tablet variants, checked 57 clauses and 13 combinations and identified six retired entries. This covers dataset text, including the change from two extra random modifiers to one. It cannot establish how an in-game search indexes a full tooltip.

Regexile accepts selected catalog IDs and bounded integers, with case-insensitive multiline matching in JavaScript for quoted clauses, leading exclusion, alternation, anchors, groups, character classes, quantifiers and digit ranges. Quoted clauses separated by spaces must all match. OR on multi-clause or negative groups uses separate searches. The [poe.re UI](https://github.com/veiset/poe.re/blob/64659cf75cb3edfcd643e531e7cfe26da9c736bc/shared/components/RegexResultBox/RegexResultBox.tsx#L63) and [Waystone generator](https://poe2regex.app/waystones) support a working budget of 250 characters. Older 50-character assumptions and client-specific differences require a manual check. Over-limit output is split at requirement boundaries and never truncated. Tests distinguish item and monster rarity, 24/25/26/99/100+, absent lines, case, signs, tier and revives. No arbitrary regex input is compiled.

For an offline audit, use the [pinned data preparation](modifiers.md) to place `mods.min.json` and `base_items.min.json` under `.local/farms`. Run `npm run audit:tablets`. The SHA-256 checks deliberately stop on a changed download. Before updating, review new English text and conflicting matches, update the explicit ID mappings and item-class lists with `node scripts/item-classes.mjs`, then review affected guide requirements and bump recipe revisions. Compare the data change in Git before accepting new hashes. Keep retired IDs. The [PoB2 notes](pob.md) cover rebuilding the tree and planner ID catalogs. Recheck [asset provenance](../public/game-assets/SOURCES.md) before publishing.

## Checkpoints

1. Baseline captured on the original routes. No uncommitted user files. Installed Next.js documentation read before code changes. The old global patch inference and 50-character assertion were inadequate evidence.
2. Separate patch evidence, public workbench and four recipe flows integrated with the domain, followed by private imports, projections, persistence and MCP. The live pobb.in reader recovered a historical 0_5 tree and 22 items. Changed digest rejection, save and separate-owner backup recovery passed in a disposable database.
3. Independent review found a silently discarded item, transferable Tablet, incorrect account after a tab switch, stale comparison display, missing plan impact, ambiguous export and weak handling of pasted secrets. The worker now verifies actual item IDs and skill provenance, and structural checks reject invalid replacements. Revisions, session binding, stale-response rejection, stored impact, export validation and credential filtering have regression coverage. Selection and pagination avoid parsing unrelated context.
4. Browser inspection found clipped controls in the short inspector, a 352px-wide Catalyst flow on a 320px viewport, a missing section scroll and a self-broadcast login race. The fixes were exercised in the integrated run. Both MCP clients and the web API also opened a newly initialized empty local workspace. Unauthenticated access returned 401.

## Baseline

Node 22.24.0, Next 16.3.6, Playwright 1.66.0 Chromium headless on Windows. `npm run lint`, `tsc --noEmit`, `npm run build` passed. Content check counted 53 filters and four guides. Build including content check took 15.59 s locally. No pre-existing changes. Existing checks skipped single-pattern collisions and inferred patch status from a shared version.

Run `npm run test:e2e -- measure` against a fresh production build. The baseline used the same measurement script on original pages with REGEXILE_BASELINE=1. Six widths (320, 390, 768, 1024, 1440, 1920), independent contexts and no network or CPU throttling. At 1440×900, median of three page loads, including first navigation, after waiting for fonts and network idle:

| Route | Transferred script bodies | HTML | First contentful paint | Load |
| --- | ---: | ---: | ---: | ---: |
| /maps | 197461 B | 12471 B | 188 ms | 230 ms |
| /farms/ritual | 195730 B | 13879 B | 180 ms | 92 ms |

The script counts encoded bodies of script-initiated JS resources, including navigation dependencies fetched during this interval. Timing is local and variable. No document overflow in the sample. Fonts, search and identity are worth preserving. Screenshots exposed a clipped mobile search placeholder, old patch labels and wrapping code bars that contradict DESIGN.md.

## After integration

Same headless measurement script on the production build with the native browser-path check enabled. Results below use medians of the three 1440px samples in the final integrated run.

| Route | Transferred script bodies | HTML | First contentful paint | Load |
| --- | ---: | ---: | ---: | ---: |
| /maps | 215149 B | 13404 B | 120 ms | 102 ms |
| /farms/ritual | 212731 B | 15148 B | 120 ms | 111 ms |

Catalog script transfer grew by 17,688 B. The parser, native engine, database and MCP stay server-side. The tree graph and sprite, farm planner and workbench load on demand. A small number of unthrottled local timings cannot establish a speedup or predict field performance.

The browser suites used keyboard search, exact clipboard output, an isolated touch context, back navigation, malformed input recovery and a short 812×375 landscape viewport. A separate smoke pass covered all 14 navigation destinations at 640×360 and 320×615 CSS pixels with device scale factor 2. This tests constrained reflow, without claiming actual browser zoom or assistive-technology acceptance. All 28 views fit, internal navigation destinations resolved, and 27 public source URLs responded with HTTP 200. The WCAG-tagged axe checks are scoped to tested states.

Captures are private local references in `.local/evidence/before` and `.local/evidence/after`. Look at `maps-1440.png`, `farms-ritual-390.png`, `workbench.png`, `farm-planner.png`, `preview.png`, `build.png`, `tree.png`, `tree-mobile.png`, `comparison.png` and `engine.png`. The browser tests generate current images and metrics. The baseline is retained separately. No screenshots are auto-approved as golden files.

Release checks ran `npm run lint`, `npm run typecheck`, `npm run check:content`, `npm run audit:tablets`, `npm test`, `npm run test:engine`, `npm run build` and `npm run test:e2e` with the native worker check enabled. The local web and MCP configuration needs no external subscription. A production launch still requires review of the upstream artwork rights, durable hosting credentials, origin configuration, HTTPS, rate limits, external OAuth subject grants and a two-user acceptance test on that deployment.

## Equipment and farm release verification

The web suite on 8b41441 passed 136 unit checks, two native engine checks and 26 browser cases. The follow-up on 4ce08de passed three targeted unit checks plus the equipment and private workspace browser flows. The fixture includes a literal level requirement of zero. The inspector keeps it in source text and omits empty or zero requirements in the summary. Tests cover unknown requirements separately.

The private workspace ran against disposable storage and synthetic accounts on a local production build. The public deployment must keep the workspace disabled until the [host checks](web-equipment.md) pass. Check the production domain separately from branch previews. Verify that Maps, current Ritual, Expedition and the new Ritual SVG respond, and that the disabled workspace returns 404 and has no navigation entry.

The [item search matrix](item-search-checks.md) records the remaining in-game and screen reader checks. Browser assertions cover live regions and filter logic only.
