<p align="center">
  <img src="public/brand/regexile-symbol-v1.svg" width="80" height="80" alt="">
</p>

# Regexile

Find the right maps and tablets, plan a farm, and compare upgrades for your Path of Exile 2 character.

**[Open the web app](https://regexile-pi.vercel.app/maps)** · **[Download Companion for Windows x64](https://github.com/SCamposs/regexile/releases/latest)**

## On the web

| Where to start | What you can do |
| --- | --- |
| [Maps](https://regexile-pi.vercel.app/maps) and [Tablets](https://regexile-pi.vercel.app/tablets/general) | Copy a search into the game, test it against English item text, or build a custom filter. |
| [Current farms](https://regexile-pi.vercel.app/farms) | Choose a Ritual strategy, check your tablet setup and estimate deferral costs. |
| [Expedition](https://regexile-pi.vercel.app/reference/expedition) | Check remnant priorities and see how detonation order affects the route. |
| [Farm archive](https://regexile-pi.vercel.app/farms/archive) | Revisit earlier recipes with their original filters and version notes. |

Press `/` to search across the library. Try **Ritual**, open **Test & edit**, and check the result before copying. Favorites and presets stay in your browser. Export presets to move them to another device.

## Windows Companion

Choose the **installer** for a regular installation or extract the **portable ZIP** into its own folder. The desktop app runs independently of the website.

1. Create a profile with your exact character name.
2. In **Build → Conectar PoB2**, select your installed Path of Building 2 executable. Complete the browser sign-in if PoB2 requests it.
3. Select **Importar e avaliar**. Use **Atualizar e reavaliar** after changing gear or passives in the game.

Compare gear from your collection, plan purchases within a budget, and follow a target passive tree. Optional MCP tools let a connected assistant inspect the imported build, simulate swaps and suggest routes. The Companion does not allocate points or buy items in the game.

[Desktop guide (PT-BR)](https://github.com/SCamposs/regexile/blob/companion-v1.9.0/docs/companion.md) · [Companion MCP (PT-BR)](https://github.com/SCamposs/regexile/blob/companion-v1.9.0/docs/companion-mcp.md) · [Desktop release history](https://github.com/SCamposs/regexile/releases)

## Run the site locally

Use Node.js 22.24 and npm. From the repository root, run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [localhost:3000/maps](http://127.0.0.1:3000/maps). The public catalog and guides work without credentials. For desktop development, check out the tag matching the Companion release you want to build.

<details>
<summary>Private workspace and farm sessions</summary>

Run `npm run workspace:init` before starting the server to create the local configuration. Keep `.local/workspace-key.txt`, the database and backups private. SQLite data is stored in plain text by default. Back up the workspace before migrating it and test recovery with a separate identity.

**Builds & plans** is paused on the public site. For local testing only, set `REGEXILE_ENABLE_BUILDS_WORKSPACE=1` in `.env.local`, restart the server and open `/builds`. Use the local key to unlock the workspace. The [equipment redesign](https://github.com/SCamposs/regexile/issues/9) tracks the planned changes.

For a sample comparison, import `tests/pob/ice-shot.xml` and `tests/pob/ice-upgrade.xml` as separate snapshots. Viewing a snapshot leaves the active selection unchanged. See [PoB2 formats and native calculations](docs/pob.md) for the optional Windows worker.

The [web workspace MCP server](docs/mcp.md) has its own configuration and storage. Hosted workspaces require durable libSQL storage, an exact HTTPS origin and private credentials. See [.env.example](.env.example) before deploying.

</details>

<details>
<summary>Checks and production build</summary>

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

The build includes content checks and needs access to Google Fonts on first run. Use `npm run start -- --hostname 127.0.0.1 --port 3000` to preview the production build. Run `npm run audit:tablets` with the [pinned modifier data](docs/modifiers.md) and `npm run test:engine` with the native worker installed.

</details>

## Project notes

[Search syntax](docs/regex.md) · [Farm sessions](docs/farms.md) · [Economy](docs/economy.md) · [Validation](docs/validation.md) · [Design](DESIGN.md) · [Asset sources](public/game-assets/SOURCES.md)

Game names, artwork and data belong to their respective owners. Regexile is an independent community tool and is not affiliated with or endorsed by Grinding Gear Games.
