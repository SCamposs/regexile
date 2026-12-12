# Catalogue and workbench checks

Reviewed on 12 December 2026 for the English PoE2 1.0 target. Catalogue IDs stay stable when a search is corrected. A target change cannot grant verification to an entry.

## Evidence and scope

| Area | Reproducible result | Limit |
| --- | --- | --- |
| Tablets | 44 active entries. Each of 57 constituent filters was compared with 1,120 expanded English rolls from the [pinned RePoE export](https://github.com/repoe-fork/poe2/blob/9f756c1867074254dee86eeb2b1c000653d588ba/data/mods.json) and 32 synthetic negative headers. All 13 combinations accepted the assembled example and rejected each single affix. | The export includes non-unique Tablet rows regardless of spawn weights. These are text checks. A combination can still be impossible on a given base or rarity. Use farm preparation to check eligibility. |
| History | Six +2 searches remain available for review. The reviewed pool contains the +1 roll only. Search for `+2` or `histórico` and open History. | Historical searches cannot be selected in the compiler. |
| Waystones | Six filters use synthetic English examples. Tests verify minimums 1–999 at and around the boundary, explicit zero, CRLF, case, collisions, malformed numbers, tier 1–16 and revives 0–6. | Item property spelling, punctuation and in-game regex behavior still require an English client check. The numeric input range is a compiler limit. It does not predict attainable rolls. |
| Search budget | [poe.re's result box](https://github.com/veiset/poe.re/blob/64659cf75cb3edfcd643e531e7cfe26da9c736bc/shared/components/RegexResultBox/RegexResultBox.tsx#L63) defaults to 250 characters. Its [Waystone generator](https://github.com/veiset/poe.re/blob/64659cf75cb3edfcd643e531e7cfe26da9c736bc/poe2/src/pages/waystone/WaystoneResult.ts) provides a secondary reference for ranges and grouping. | This working budget has no independent in-game validation. |

The local matcher uses case-insensitive multiline JavaScript expressions. Adjacent quoted clauses must all match the same item. An OR between groups containing multiple clauses produces separate searches, preserving the AND inside each group. Oversized AND searches split at clause boundaries. Each part must match the same item. No search is truncated.

Paste one item at a time, up to 16,384 characters. Duplicate class, rarity, base or tier headers can reveal accidentally combined items. Fragments without headers may be indistinguishable from a single item. The workbench tests text, while the farm checker evaluates requirements across slots.

## Regression examples

* A `Rarity: Rare` header alone previously passed the rare Ritual monster filter. Try **Try header only**, then **Try example lines** on Rare Ritual Monsters.
* A positive Attack Speed line does not satisfy Pack Size. Item Rarity and Monster Rarity stay separate. A minimum of 25 rejects `+004%`, `+24%` and incomplete percentages.
* A missing Monster Rarity roll is named explicitly when testing the two-part Ritual Waystone filter. The Abyss Waystone defaults to boundary examples of 39%, 40% and 41%.

## Presets

Favorites and saved presets remain local to the browser and origin. Version 1 JSON exports contain the target patch, IDs, mode, minimums and canonical searches. They exclude pasted text. Import accepts up to 32 KiB. The compiler rebuilds expressions from the validated definition. Changed output or a different patch requires review. Retired IDs and unknown fields are rejected.

The browser library keeps up to 20 presets. Saving reads the latest stored records and updates other open workbenches. Reordered duplicates share a slot. Full libraries require explicit removal before a new save. Unreadable libraries are protected from replacement. Existing readable definitions can still be loaded and exported. Browser storage does not guarantee transactional coordination of simultaneous writes.

## Reproduction

Run from the repository root with the reviewed [compressed dataset](https://repoe-fork.github.io/poe2/mods.min.json) at `.local/farms/mods.min.json`. The script verifies SHA-256 `d24f35a83cf0fdfddec2defc4155e8a51e3696acac8c4752b9e237ceb5e3338f` before testing. A changed digest requires a separate review of the data.

```sh
npm run check:content
npm run audit:tablets
node --import tsx --test "tests/core/regex*.test.ts"
```

For a local search microbenchmark, the previous search implementation from `620fa99` and the revised implementation used the same in-memory catalogue and guides in Node 22.24.0. Entry IDs, guide slugs and section anchors were compared before timing. Each of five warm batches ran 50 cycles of 12 queries through `filterEntries`, `filterFarmGuides` and `guideAnchor` for every returned guide. The queries were Ritual 25, Pack Size, abismo, raridade, wisps, hiveblood, Ritual, Omen, Monster Rarity, Jado, Item Rarity and Expedition. Median batch time fell from 471 ms to 32 ms with normalized text cached per record. This measurement excludes initial indexing, rendering, navigation and network time.
