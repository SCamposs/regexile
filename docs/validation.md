# PoE2 1.0 delivery matrix

Local work from `a13e09b`, 2026-12-12. Keep private XML, credentials, engine checkouts and raw captures under ignored `.local/`. Run tests with isolated identities. The original game and a real screen reader are outside the automated test coverage.

| Scope | Acceptance evidence | Progress |
| --- | --- | --- |
| §1–3, 14 | Baseline lint, tsc, production build, desktop and mobile measurements | Passed on original source |
| §4, 6 | English dataset audit, migration, thresholds and collision tests, exact clipboard E2E | In progress |
| §5, 15 | Shared database, owner isolation, conflicts, restart, backup restore, bounded input | In progress |
| §7, 12 | Four recipes, distributed checks, resume, log and historical price tests | In progress |
| §8–9 | Import sets, snapshot diff, combined swaps, fixed PoB2 worker | In progress |
| §10 | STDIO and HTTP discovery, access and isolation with real clients | In progress |
| §11 | Official tree, .build projection and backup conflicts | In progress |
| §13–14 | Inspector, keyboard, reflow, screenshots, comparison to baseline | Pending |
| §16–18 | Integrated E2E, review, setup and release notes | Pending |

## Baseline

Node 22.24.0, Next 16.3.6, Playwright 1.66.0 Chromium headless on Windows. `npm run lint`, `tsc --noEmit`, `npm run build` passed. Content check counted 53 filters and four guides. Build including content check took 15.59 s locally. No pre-existing changes. Existing checks skipped single-pattern collisions and inferred patch status from a shared version.

Run `npm run test:e2e -- measure` against a fresh production build. The baseline used the same measurement script on original pages with REGEXILE_BASELINE=1. Six widths (320, 390, 768, 1024, 1440, 1920), independent contexts and no network or CPU throttling. At 1440×900, median of three page loads, including first navigation, after waiting for fonts and network idle:

| Route | Transferred script bodies | HTML | First contentful paint | Load |
| --- | ---: | ---: | ---: | ---: |
| /maps | 197461 B | 12471 B | 188 ms | 230 ms |
| /farms/ritual | 195730 B | 13879 B | 180 ms | 92 ms |

The script counts encoded bodies of script-initiated JS resources, including navigation dependencies fetched during this interval. Timing is local and variable. No document overflow in the sample. Fonts, search and identity are worth preserving. Screenshots exposed a clipped mobile search placeholder, old patch labels and wrapping code bars that contradict DESIGN.md.
