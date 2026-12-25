# English item search and announcements

## Game client · issue #1

**Pending.** Record the client patch and hotfix from the game, language, date, stash/search surface and Regexile commit for each run. Use the current English catalogue. Skip History and archived guides. Copy the full pattern from the named card, including quotes and spaces. Clear the in-game search before each paste and check for truncation. Compare the highlighted items with the individual English lines on each item. A missing example stays untested.

### Waystones on `/maps`

Values are percentages unless marked T for tier. A slash separates properties on one item. Keep other properties constant where possible.

| Card | Should highlight | Should stay dim |
| --- | --- | --- |
| Ritual · Pack Size or Monster Rarity | Either line alone, including a roll below 25, or both | Neither line, even with Item Rarity |
| Ritual · 25%+ Pack Size + Monster Rarity | Pack/Monster 25/25, 26/25, 25/26 | 24/25, 25/24, either missing, 25 Pack with only Item Rarity |
| Tribute Economy · 30%+ Pack Size | 30, 31 | 29, missing Pack Size |
| Abyss Rares Recommended Waystone | Tier/Item/Monster T15/40/40, T16/41/40, T15/40/41 | T14/40/40, T15/39/40, T15/40/39, either rarity missing |

### Combined Tablet cards

For each pair below, use the combined button. Inspect **A+B on one Tablet** (highlight), **A only**, **B only** and **neither** (all dim). Put the A-only and B-only Tablets in the same search view and verify neither highlights. Use Individual filters to diagnose partial matches. For support groups, try each available alternative with and without the extra modifier. These checks describe search conditions and do not establish which rolls can coexist.

| Page under `/tablets/` | A | B (repeat for each named card) |
| --- | --- | --- |
| general · Fractured Orb | One additional random modifier | Pack Size, Monster Rarity or Effectiveness |
| irradiated | Effectiveness | Rare Monster Quantity, Item Rarity, Monster Rarity |
| ritual | Additional rerolls | Reduced deferral cost, reduced reroll cost |
| ritual | Omen chance | Reduced deferral cost, reduced reroll cost |
| ritual | Reduced reroll cost | Reduced deferral cost |
| delirium | Summoning Circle | Unique bosses |
| delirium | Effectiveness | Rare monsters |
| delirium | Fracturing Mirrors | Simulacrum splinter stack size |
| breach | Hiveblood | Wombgift quantity, higher-level Wombgifts |
| abyss · Abyss Rares | One additional random modifier | Rare monsters, Pack Size, Monster Rarity, Item Rarity, Effectiveness or increased Abyss monsters |

Log each card and case with the actual pattern, relevant item lines, expected and observed highlights, truncation and any mismatch. Keep personal identifiers out of the record. A successful simulation alone leaves `clientTested` false.

Run `node --import tsx --test tests/core/shipped-filters.test.ts` for the offline check. The test exercises the shipped expressions and the workbench independently, including synthetic out-of-range and missing data. The workbench rejects two complete pasted item headers. Headerless fragments cannot reliably establish item boundaries.

## Screen reader · issue #2

**Manual speech check pending in this web run.** Record OS, browser and screen reader versions, date, site commit and speech mode. Start each of `/maps` and `/farms/ritual` without query parameters. Focus search with slash, paste each query as one edit and wait for speech before replacing the whole query. For each step record actual speech, omissions, duplicates, focus changes and any unexpected reading of the result list.

| Action on each page | Expected announcement once per action |
| --- | --- |
| First search `Wombgift` | 4 regex matches · 0 current · 1 archived |
| Replace with `nogibberish` | 0 regex matches · 0 current · 0 archived |
| Replace with `Ritual 25` | 3 regex matches · 1 current · 2 archived |
| Use Enter on Copy Waystone regex for the 25/25 result | Regex copied. |
| Repeat with both clipboard writes and fallback copying blocked | Copy failed. Select and copy the regex manually. |

Focus should remain on the search field or activated button. Blocking the Clipboard API alone may still permit the fallback. If copying succeeds, record the failure case as untested.

Run `npm run test:e2e -- announcements` after a production build. Headless Chromium 160.0.8195.19 passed both routes against local development and production builds. The tests observe changes to the original live region, check list placement, names and focus, and simulate both clipboard outcomes. Only a real reader can verify spoken output.
