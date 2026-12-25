# Path of Exile 2 game assets

Regexile uses local images to identify game content. The registry distinguishes Path of Exile 2 game artwork from illustrations and portraits supplied by the repository owner. An owner-supplied file records how the asset arrived and does not establish its upstream license.

The Path of Exile 2 Wiki was used to confirm item names and icon categories. PoE2DB provided the matching game-art paths and public CDN files because the wiki's automated-download protection blocks direct retrieval.

| Local file | Item | Reference |
| --- | --- | --- |
| `adaptive-catalyst.webp` | Adaptive Catalyst | https://www.poe2wiki.net/wiki/Adaptive_Catalyst |
| `abyss-pit.png` | Abyss pit illustration | Supplied by the Regexile repository owner |
| `abyss-tablet.webp` | Abyss Tablet | https://poe2db.tw/us/Abyss_Tablet |
| `blue-wisp.png` | Blue Wildwood wisp illustration | Supplied by the Regexile repository owner |
| `breach-tablet.webp` | Breach Tablet | https://www.poe2wiki.net/wiki/Breach_Tablet |
| `cleansed-area.png` | Cleansed area illustration | Supplied by the Regexile repository owner |
| `cryptic-key.png` | Cryptic Key illustration | Supplied by the Regexile repository owner |
| `delirium-tablet.webp` | Delirium Tablet | https://poe2db.tw/us/Delirium_Tablet |
| `doryani.png` | Doryani transparent portrait | Supplied by the Regexile repository owner |
| `doryani-careful-procurement.webp` | Doryani node: Careful Procurement | https://poe2db.tw/Masters_of_the_Atlas |
| `doryani-disengaged-safeties.webp` | Doryani node: Disengaged Safeties | https://poe2db.tw/Masters_of_the_Atlas |
| `doryani-evolutionary-pressure.webp` | Doryani node: Evolutionary Pressure | https://poe2db.tw/Masters_of_the_Atlas |
| `doryani-improved-calibration.webp` | Doryani node: Improved Calibration | https://poe2db.tw/Masters_of_the_Atlas |
| `doryani-stitch-the-flesh.webp` | Doryani node: Stitch the Flesh | https://poe2db.tw/Masters_of_the_Atlas |
| `expedition-tablet.webp` | Expedition Tablet | https://poe2db.tw/us/Expedition_Tablet |
| `freedom-of-faith.webp` | Freedom of Faith | https://www.poe2wiki.net/wiki/Freedom_of_Faith |
| `fracturing-orb.webp` | Fracturing Orb | https://poe2db.tw/us/Fracturing_Orb |
| `head-of-the-king.webp` | Head of the King | https://www.poe2wiki.net/wiki/Head_of_the_King |
| `irradiated-tablet.webp` | Irradiated Tablet | https://poe2db.tw/us/Irradiated_Tablet |
| `hilda.png` | Hilda transparent portrait | Supplied by the Regexile repository owner |
| `jado.png` | Jado transparent portrait | Supplied by the Regexile repository owner |
| `jado-keen-appraisal.webp` | Jado node: Keen Appraisal | https://poe2db.tw/us/Masters_of_the_Atlas |
| `jado-mysterious-gifts.webp` | Jado node: Mysterious Gifts | https://poe2db.tw/Atlas_Masters |
| `jado-partial-translation.webp` | Jado node: Partial Translation | https://poe2db.tw/Masters_of_the_Atlas |
| `jado-trove-seekers.webp` | Jado node: Trove Seekers | https://poe2db.tw/Atlas_Masters |
| `jado-unforeseen-threats.webp` | Jado node: Unforeseen Threats | https://poe2db.tw/Masters_of_the_Atlas |
| `jado-unexpected-mission.webp` | Jado node: Unexpected Mission | https://poe2db.tw/Masters_of_the_Atlas |
| `lavish-wombgift.webp` | Lavish Wombgift | https://www.poe2wiki.net/wiki/Lavish_Wombgift |
| `omen-chaotic-effectiveness.webp` | Omen of Chaotic Effectiveness | https://poe2db.tw/Omen_of_Chaotic_Effectiveness |
| `omen-chaotic-quantity.webp` | Omen of Chaotic Quantity | https://poe2db.tw/Omen_of_Chaotic_Quantity |
| `overseer-tablet.webp` | Overseer Tablet | https://poe2db.tw/us/Overseer_Tablet |
| `purple-wisp.png` | Purple Wildwood wisp illustration | Supplied by the Regexile repository owner |
| `ritual-altar.png` | Ritual altar illustration | Supplied by the Regexile repository owner |
| `ritual-tablet.webp` | Ritual Tablet | https://www.poe2wiki.net/wiki/Ritual_Tablet |
| `sacred-bloom.webp` | Sacred Bloom | https://poe2db.tw/us/Sacred_Bloom |
| `strong-box.png` | Strongbox illustration | Supplied by the Regexile repository owner |
| `tablet-map-device.png` | Four-slot Tablet map device illustration | Supplied by the Regexile repository owner |
| `temple-tablet.webp` | Temple Tablet | https://poe2db.tw/us/Temple_Tablet |
| `viridian-wildwood.png` | Viridian Wildwood illustration | Supplied by the Regexile repository owner |
| `waystone-tier-15.webp` | Waystone (Tier 15) | https://www.poe2wiki.net/wiki/Waystone_(Tier_15) |
| `yellow-wisp.png` | Yellow Wildwood wisp illustration | Supplied by the Regexile repository owner |

Matching metadata and art paths were checked on https://poe2db.tw/.

## Mechanic icons

The PNG files under `mechanic-icons/` were supplied directly by the Regexile repository owner for use in mechanic navigation. Their descriptive filenames are preserved in the shared asset registry.

## Passive tree 1.0.0

The second review retained the original graph and sprite. The weapon-set filter, node ID search and comparison marks come from the selected PoB2 snapshots and the viewer. They do not modify the GGG assets.

Grinding Gear Games provides the PoE2 passive tree through its [documented data export](https://www.pathofexile.com/developer/docs/data). Checked on 2026-12-12 at [tag 1.0.0](https://github.com/grindinggear/poe2-skilltree-export/tree/73854d1d3484e99dac5a4f82f3b6e0ab9ee45c18).

* `poe2-tree-1-0.json` projects [data.json](https://github.com/grindinggear/poe2-skilltree-export/blob/1.0.0/data.json) and [skills.json](https://github.com/grindinggear/poe2-skilltree-export/blob/1.0.0/assets/skills.json) into 5,422 searchable nodes with positions, displayable edges and English stat lines.
* `poe2-passives-1-0.webp` is the original [skills.webp](https://github.com/grindinggear/poe2-skilltree-export/blob/1.0.0/assets/skills.webp) sprite sheet, 1176 × 1606, 531,698 bytes. SHA-256 `776d36e936e8b4fc2583b6a35376d24aeed3abc2dcc8b2c0dd7321b1d00d0e06`. The generator verifies both inputs and artwork before writing. 4,986 nodes have a frame in this sheet. Others use a plain marker.

GGG retains ownership. Its [developer guidelines](https://www.pathofexile.com/developer/docs/index) restrict commercial use. See also sections 6–7 of the [terms of use](https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy). The export repository has no separate open license. These files support personal, non-commercial reference. Confirm rights and conditions before external distribution or commercial use.

## Current farm illustrations

See the [illustration inventory](../../docs/farm-illustrations.md) for original Regexile SVGs under `public/reference/farms`, their current usage and the PNGs preserved for archived guides.
