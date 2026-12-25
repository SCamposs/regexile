# Farm illustrations outside Masters

The eight SVGs in [reference/farms](../public/reference/farms) are original Regexile drawings. Their source is the path geometry committed here. They contain flat fills on a transparent 96 × 96 canvas, without embedded images, fonts or external resources. They identify concepts in guides. They do not depict the exact in-game UI.

The [asset registry](../src/content/game-assets.ts) now points to these SVGs. Only Ritual has a current farm page. The other seven symbols are available for reuse and are not loaded by the current guide. The old PNGs came from the repository owner as recorded in [SOURCES](../public/game-assets/SOURCES.md). Their upstream origin remains unverified.

## Owner-supplied illustrations

Each stem refers to the preserved PNG in `public/game-assets` and, where indicated, the new SVG under `public/reference/farms`. The archive columns give the guide slug under `/farms/archive/{revision}/`. Search and archive indexes may reuse the same images.

| Stem | 0.5.5 | 1.0.0 | Current treatment |
| --- | --- | --- | --- |
| ritual-altar | ritual | ritual | Antlered altar and gold flame in the current Ritual header. The item WebP remains the guide fallback. |
| abyss-pit | abyss-rares | abyss-rares | Split silhouette around a central opening |
| tablet-map-device | ritual, abyss-rares | — | Four separate slots around a central diamond |
| viridian-wildwood | fractured-orb | fractured-orb | Branches and forked roots |
| cleansed-area | fractured-orb | fractured-orb | Leaves opening toward a star |
| blue-wisp | fractured-orb | fractured-orb | Rising blue trail |
| purple-wisp | fractured-orb | fractured-orb | Upright violet trail |
| yellow-wisp | fractured-orb | fractured-orb | Falling gold trail |
| cryptic-key, strong-box | ritual | — | Preserved with the Jado strategy. No new artwork for this Master-linked checklist. |

The older illustrations rely on texture, glow and small highlights that disappear at navigation sizes. The new silhouettes follow the flat sidebar marks. The wisps also differ in shape and direction so hue is secondary. Never replace files referenced by the two archived JSON manifests in place.

## Other visual references retained

| Files | Use |
| --- | --- |
| `mechanic-icons/head-of-the-king-mark.svg` | Existing white emblem in the current farm index and current guide search results |
| `mechanic-icons/{abyss,breach,delirium,expedition,incursion,ritual}.png` | Sidebar and regex library for their Tablet categories, with Incursion for Temple. Expedition also identifies the reference guide. Delirium appears in both archived Abyss guides. |
| `mechanic-icons/trial-of-{chaos,sekhema}.png` | Registry only |
| `reference/expedition/{cold,moon,opulent}-rune.svg` | Original [Expedition](expedition.md) diagrams and ordering example. Removed CSS glow, retained the gold highlight border. |
| `waystone-tier-15.webp`, `{overseer,irradiated}-tablet.webp` | Maps, General and Irradiated library icons. Waystone also appears in Ritual and all four archived guides in both revisions. |
| `expedition-tablet.webp`, `temple-tablet.webp`, `delirium-tablet.webp` | Expedition field guide for the first, registry only for the latter two |
| `head-of-the-king.webp`, `ritual-tablet.webp`, `freedom-of-faith.webp` | Ritual fallback and setup, archived Ritual guides. Ritual Tablet also appears in archived Fractured Orb guides. |
| `currency/{alchemy,augmentation,divine,exalted,regal,transmutation}.webp` | Current Ritual bulk crafting disclosure |
| `lavish-wombgift.webp`, `adaptive-catalyst.webp`, `breach-tablet.webp` | Archived Catalyst guides |
| `abyss-tablet.webp`, `omen-chaotic-{effectiveness,quantity}.webp` | Archived Abyss guides |
| `fracturing-orb.webp`, `sacred-bloom.webp` | Archived Fractured Orb guides |
| `poe2-passives-1-0.webp` | Private passive tree sprite |

Item reference art, navigation icons, Masters, brand assets and the tree sprite retain their existing provenance. This review grants no additional rights to external images.

## Review

Compared the original and revised Ritual header and Expedition sequence in headless Chromium 160.0.8195.19 at 1440 × 1000 and 320 × 1000 CSS pixels. The header retained its dimensions, with a clearer altar against charcoal. At 320 px the sequence now gives “Highlighted” room before the divider. No page overflow on either route. Reviewed all eight pairs in a separate comparison grid at both widths, including 24 px previews, without changing archived pages. The lowest solid fill contrast against the lightest charcoal surface (`#191b21`) is 7.58:1 for antique gold.

- Run `npm run check:content` to check frozen asset hashes in both snapshots.
- Run `npm run test:e2e -- farm-art.spec.ts` after building to check the current hero, browser decoding, dimensions, visible fill and transparent edges.
