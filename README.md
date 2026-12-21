# Regexile

A Path of Exile 2 companion for English item searches, farming sessions and PoB2 upgrades. The current target is 1.0. Read the [current regression review](docs/phase2.md) and [capability matrix](docs/validation.md) before treating a match or projection as a game result.

## Windows Companion

Open the [Companion guide](docs/companion.md) for the Windows overlay, manual panel capture and the read-only local Codex MCP connector. Build with `npm run companion:build` on Windows x64. The app uses the local Node installation and WebView2. It does not require starting Next.js.

The web workspace also offers **GPT sheet · PT-BR** in the snapshot and saved plan exports. Review and copy or download it directly. The web app has no access to the desktop session, global shortcut or ChatGPT login.

## Local setup

Use Node.js 22.24 and npm. Run these commands from the checkout in PowerShell. Next.js 16.3.6 uses the Node runtime for the workspace service. The first production build needs access to the Google font files.

```powershell
npm ci
npm run workspace:init
npm run build
npm run start -- --hostname 127.0.0.1 --port 3000
```

Open [Maps](http://127.0.0.1:3000/maps). For development use `npm run dev -- --hostname 127.0.0.1` instead of the last two commands. The public catalog and four guides work without the initialization step. Initialization creates the private configuration once, preserves existing files and does not create an account on any external service.

**Builds & plans** is paused while the [equipment and workspace redesign](https://github.com/SCamposs/regexile/issues/9) is pending. To test the existing workbench locally, set `REGEXILE_ENABLE_BUILDS_WORKSPACE=1` in `.env.local`, restart the server and open [Builds](http://127.0.0.1:3000/builds) directly. Enter the key from `.local/workspace-key.txt` and keep it out of chats and screenshots. Farm sessions and existing workspace data remain available through their existing workflows.

Run `npm run mcp:http` in another terminal from the same folder for [Streamable HTTP](docs/mcp.md) on loopback port 3333. A local client can launch STDIO directly with `node --env-file-if-exists=.env.local --import tsx src/mcp/stdio.ts`. The [client examples](docs/mcp.md#codex-clients) include Codex TOML and hosted OAuth requirements. No LLM key is needed.

### Optional native runtime for real calculations

On Windows x64 with Git and MinGW-w64 GCC available, run `.\scripts\engine\setup.ps1` then `npm run test:engine`. The setup pins the PoB2 release, verifies runtime DLL hashes and compiles a local host. The ignored engine directory is reserved for this installation. The checkout works without the engine for import, direct item comparisons and plans. See [engine setup, update and limitations](docs/pob.md) before changing the version. Keep the worker on a trusted host. It runs under the local OS account.

## Try the complete workflows

1. **Filter**. Use / or Ctrl/Cmd+K to search for `Ritual 25`. Open **Test & edit**, try 24% and 25%, inspect the English lines, then copy exactly. Stars and presets live in this browser. A preset export contains filter definitions and generated searches, with no pasted item. Import a JSON preset to reuse it. A changed definition shows the proposed search for review. The **History** filter preserves retired entries. See [search examples and limits](docs/regex.md).
2. **Farm**. Open Ritual, Catalyst, Abyss Rares or Fractured Orb. Use **Plan a session**, enter the actual slot count, paste English items and address the missing requirements. Save progress before leaving. **Repeat setup** starts a fresh draft with the same context and pasted items. Recheck remaining uses before saving. The guide retains a private checklist, map counter and optional ledger. See the [Catalyst walkthrough](docs/farms.md) and [economic calculations](docs/economy.md).
3. **Import**. Upload a PoB2 XML file, paste a code or use a public pobb.in link in [Builds](http://127.0.0.1:3000/builds). The sample `tests/pob/ice-shot.xml` uses a level 44 Deadeye. Preview loadout B, item set 8, skill set 4, tree 2, configuration 3, group 1 and weapon set 1. Name and save. Import `tests/pob/ice-upgrade.xml` separately as a reference for a side-by-side comparison. Use **Viewing snapshot** to browse without changing the MCP default. Select **Make active** to change that default. Compare with another snapshot, then search for a passive by name or ID such as `#4` and filter by weapon set.
4. **Upgrade**. Paste each English candidate separately in **Items & plans**. Use the synthetic items below to reproduce the two-slot test. Pick Helmet and Boots, set a budget and mark any owned items. Add Fire Resistance, current 80 and minimum 75, as a required additive constraint. Expect a projected 71 for these supplied inputs. **Calculate with PoB2** separately uses the actual character context. Save a proposal and review its shopping list. A status change records manual progress only. Switching snapshots keeps draft inputs in this tab and discards calculated results. Save before reloading, closing or locking.
5. **Continue in another client**. Read `list_workspace`, `get_context` with field `plans` and `get_context` with field `candidates`. Write only after reviewing the proposal and current revision. Use **Refresh** on the web. If someone changed the same plan, choose **Keep as new proposal** or discard the draft and load the latest version. **Chat summary** produces a selective, reviewable fallback. An export may contain personal information even when credentials are excluded.
6. **Take it back**. Use **PoB2 with swaps** for a modified XML copy and reopen it in PoB2. **Export .build** projects supported fields of a selected snapshot into the [GGG Build Planner format](https://www.pathofexile.com/developer/docs/game). Read the omissions, especially weapon set 3 passives. Use **Backup** to preserve the entire supported workspace.

```text
Item Class: Helmets
Rarity: Rare
Test Hat
Shabby Hood
--------
Item Level: 43
--------
+49 to maximum Life
+8% to Fire Resistance
```

```text
Item Class: Boots
Rarity: Rare
Test Trail
Rawhide Boots
--------
Item Level: 44
--------
+45 to maximum Life
+29% to Cold Resistance
```

## Persistence and privacy

The public UI reads versioned content. Build imports, candidate gear, proposals, recipe snapshots and farm logs are private. A signed HttpOnly, SameSite=Strict cookie lasts eight hours. Actions require the current session identifier and matching origin. A new sign-in invalidates open tabs. **Lock** clears the browser session. Rotate leaked keys in the environment and restart the processes. There is no game session or automatic Atlas sync.

Both transports and the POST-only web API call `src/server/service.ts` and the same domain modules. A validated owner record in libSQL holds the small workspace. Each update compares the prior revision in a single SQL statement. A stale save fails, including a replay after an uncertain response. Refresh and inspect the current state before retrying. The local SQLite file defaults to `.local/regexile.db`. Protect this folder and backups through OS access controls. Stored content is plain data, without application-level encryption.

**Backup and migration**. Download a private JSON backup before updates. Schema v1 reads as v2 with an empty sessions array and is persisted at the next successful mutation. New databases create the workspace table on first access. Restore validates the version, IDs, references, snapshots, size and plan impact, then previews additions and conflicts. Confirmation inserts missing records atomically. Conflicting records block the merge. Existing active selection wins. Earlier direct comparisons remain in the backup as impact version 1. Compare and update a historical proposal to generate version 2. Restore checks slot references on historical plans and recomputes version 2 impact before merging. Test recovery with a separate empty identity before replacing a deployment. Backups exclude server configuration, browser favorites and local presets. The current ceiling is 3,000,000 UTF-8 bytes per workspace, 100 snapshots, 500 candidates, 250 plans and 200 sessions. The request limit is 4 MiB.

**Hosting**. Configure the same durable libSQL URL and token for the Next server and MCP process, identical owner IDs, HTTPS web origin, and private grants in the host's secret manager. See [.env.example](.env.example). File storage is refused on Vercel. Keep the worker disabled on ephemeral servers. Run HTTP MCP behind a TLS proxy with a configured OAuth issuer, explicit subjects, limits and private caching as described in [remote deployment](docs/mcp.md#hosted-http-and-chatgpt). Test with two separate identities before connecting an external assistant. No production deployment or OAuth registration is part of this checkout.

## Verification and maintenance

```powershell
npm run lint
npm run typecheck
npm run check:content
# With the pinned RePoE files in .local/farms (see docs/modifiers.md)
npm run audit:tablets
node --import tsx src/domain/farms/extract.ts
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

Playwright uses a dedicated temporary identity, database, browser context and port 37841. With a provisioned worker, set `$env:REGEXILE_CHECK_ENGINE='1'` before the E2E command to also require the native result through the browser. Verify the isolated engine separately with `npm run test:engine`. Native negative tests report skips if the binary is unavailable. See [test evidence and dataset audit](docs/validation.md), [modifier coverage](docs/modifiers.md), [build formats](docs/pob.md), [asset provenance](public/game-assets/SOURCES.md), [product](PRODUCT.md) and [design](DESIGN.md).

Game names, artwork and data belong to their respective owners. Regexile is an independent community tool and is not affiliated with or endorsed by Grinding Gear Games.
