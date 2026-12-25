# Builds & plans review

The public entry stays hidden. For local review, follow [workspace setup](../README.md#local-setup) and enable `REGEXILE_ENABLE_BUILDS_WORKSPACE=1` on the test host. Open `/builds` directly. A missing flag returns 404. The flag controls page visibility. The existing authenticated API enforces origin, session, owner and write access for each workspace operation.

## What the overview shows

- Select a saved character or reference with **Viewing snapshot**. **Duplicate & change sets** imports a separate selection. Browsing leaves the MCP default alone. Only an explicit activation or a new character import changes the default.
- Equipment uses the active item and weapon sets from the saved PoB2 import. A slot with ID zero is empty. Missing references are unavailable and absent slots are unknown. The separate tree list shows imported jewels and flags unconfirmed activity. A jewel outside the current weapon allocation cannot be counted as equipped from this list.
- Hover or focus for a short preview. Open with Enter, Space, click or touch to read properties, tagged modifier groups, known socket information and the complete item text. Escape closes the dialog and restores focus. **Copy item** copies the private source exactly. Review it before sharing. **Equipment list** retains compact text access.
- The inspector groups lines by source tags, including variant markers. It does not evaluate variants or grant effects. The raw item remains authoritative for unfamiliar lines. The modifier reference lists possible rolls for supported bases. It cannot identify a rolled tier by itself.
- The access line indicates whether the server has the native PoB2 runtime configured. The runtime can still reject an unsupported calculation. Direct item changes and projections remain distinct from the native result. A host or origin error needs configuration review. A temporary connection error can retry the read.

## Artwork decision

Reviewed [GGG's item and character schema](https://www.pathofexile.com/developer/docs/reference) and [third-party policy and rate limits](https://www.pathofexile.com/developer/docs). An API item can have an icon, dimensions and socketed items. This workbench receives PoB2 snapshots and pasted text. The [import](../src/domain/pob/parse.ts) preserves local item IDs, slot names, raw lines, range attributes and RuneSlot metadata. The [web projection](../src/server/projections.ts) limits item data to the selected equipment and tree. Optional base, unique or variant lines provide no verified, licensed mapping to artwork. An observed CDN URL is insufficient to identify another item or authorize redistribution.

The [slot glyphs](../src/components/slot-art.tsx) are original Regexile SVG paths from the Companion design, versioned with the app. Recognized base classes select a few category silhouettes. Other slots use a neutral symbol or question mark. Rarity is written out. No game images, remote fetch, URL synthesis, new account access, server cache, background refresh or API quota are needed for inspection. The drawings work offline once the app is loaded. Review attribution, permitted caching and distribution, expiry, versioned variant coverage and rate limits before adding any external source.

## Release evidence

Run the following against disposable data.

- `npm test` covers slot selection, categories, unrecognized text, import formats, persistence and access boundaries. Run `npm run test:engine` on the configured Windows host.
- Build the site and run `npm run test:e2e -- flows.spec.ts gear.spec.ts workspace-access.spec.ts`. Set `REGEXILE_CHECK_ENGINE=1` for the native comparison. The flows use a disposable database and keys with the HTTP MCP client. The gear test supplies a synthetic projection for narrow, touch and focus checks. Access tests simulate outages separately from real session checks.
- Before publishing the link, verify the exact deployed origin, durable database, owner separation and continued availability of previously saved snapshots and plans with an authorized account. Repeat import, comparison, available calculations, save, export and MCP reads on that host. Local fixture success cannot establish those conditions. Keep the Companion for live character capture.
