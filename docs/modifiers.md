# Campaign modifier reference

Reviewed 12 December 2026 against the English [RePoE PoE2 1.0.0.2.4 dataset](https://repoe-fork.github.io/poe2/) at [revision 9f756c1](https://github.com/repoe-fork/poe2/tree/9f756c1867074254dee86eeb2b1c000653d588ba/data). The lookup covers flat maximum life, four individual resistances and movement speed. It accepts a standard helmet or boots base and the item's own level. Missing levels, unknown names, Runeforged variants, bases above their drop threshold relative to the supplied level and other classes receive no projection.

## Evidence

The extraction applies the [first matching spawn weight](https://raw.githubusercontent.com/repoe-fork/repoe/master/RePoE/docs/mods.md) to each released standard base. Only item-domain, single-stat natural prefixes and suffixes qualify. The script checks that the selected rows have no extra generation weights, each family has unique level thresholds and every retained base of the same class has identical applicable affixes. This produced 115 helmet IDs and 91 boots IDs with 40 and 45 rows respectively. The two Studded Boots base IDs have the same supported modifiers. The lookup uses the lower of their two drop levels.

Tier labels use the [PoB2 0.25.0 eligible family ordering](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/9a094f80853e72e5ca4a71530363dd5ea478dcb0/src/Classes/ItemsTab.lua#L2404-L2471) and its [tier numbering](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/9a094f80853e72e5ca4a71530363dd5ea478dcb0/src/Classes/ItemsTab.lua#L1094-L1099). T1 is the highest eligible member of the full family on that base. Filtering by item level happens afterwards. This is a computed reference and has not been verified in the client.

The natural roll names, levels and ranges were cross-checked against the public modifier tables on PoE2DB for [Boots](https://poe2db.tw/us/Boots_dex) and [Helmets](https://poe2db.tw/us/Helmets_dex). For example, ilvl 44 boots can show the 20% Movement Speed tier. The 25% tier requires ilvl 46. Chaos Resistance at +12–15% becomes eligible at ilvl 44.

**Life values changed.** [GGG’s 1.0.0 notes](https://pathofexile2.com/community/post/683) report rebalanced armour life prefixes. The [PoB2 0.25.0 table](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/9a094f80853e72e5ca4a71530363dd5ea478dcb0/src/Data/ModItem.lua#L87-L92) still has the older values for IncreasedLife5–10. For Robust, RePoE and both current PoE2DB tables show +80–99 at ilvl 38 while PoB2 shows +70–84. Regexile displays the current dataset range, keeps imported values intact and does not claim game verification.

Natural roll eligibility alone cannot predict a gamble, an Essence outcome, a unique item, existing affix conflicts or crafting probabilities. A [Divine Orb](https://poe2db.tw/us/Divine_Orb) rerolls existing values within their ranges. It cannot select a higher tier.

## Reproduce

After installing the project, download the two [RePoE JSON files](https://repoe-fork.github.io/poe2/) and optionally save the two public PoE2DB HTML pages as data. The SHA-256 guards prevent an unnoticed dataset change. The scripts do not execute page JavaScript.

```powershell
New-Item -ItemType Directory -Force -Path .local/farms,.local/mcp
Invoke-WebRequest https://repoe-fork.github.io/poe2/mods.min.json -OutFile .local/farms/mods.min.json
Invoke-WebRequest https://repoe-fork.github.io/poe2/base_items.min.json -OutFile .local/farms/base_items.min.json
Invoke-WebRequest https://poe2db.tw/us/Boots_dex -OutFile .local/mcp/Boots_dex.html
Invoke-WebRequest https://poe2db.tw/us/Helmets_dex -OutFile .local/mcp/Helmets_dex.html
node src/domain/modifiers/extract.mjs .local/farms .local/mcp
node --import tsx --test tests/modifiers/reference.test.ts
```

Omit the second directory to compare only the two RePoE inputs with the committed projection. For an intentional update, review both source changes and tier ordering, update the pinned digests and metadata, then pass `--write` after the two directories. Review the resulting diff. GGG owns the original game data. The script extracts factual values only.
