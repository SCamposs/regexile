# Regexile MCP

The MCP server and web workspace call the same validated service against the same database. A caller never supplies the workspace owner. An authenticated user can still use the catalog anonymously in the web UI. MCP protects every tool, including catalog reads and discovery. No tool can run a command, operate the game, buy gear or read the desktop clipboard.

## Local setup

Run `npm ci` in the project root with Node 22.24 or later. The scripts need the project’s local `tsx` installation. On a fresh checkout use `npm run workspace:init` to create an ignored `.env.local` and read the matching key privately from `.local/workspace-key.txt`. Existing configuration is preserved.

For a custom configuration, choose a strong independent token for each grant. Generate a random token locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Save it privately and never paste it into a conversation.

```dotenv
REGEXILE_DB_URL=file:.local/regexile.db
REGEXILE_USERS='[{"userId":"player","token":"<replace-with-a-random-token>","canWrite":true}]'
REGEXILE_MCP_TOKEN=<same-private-token>
REGEXILE_MCP_PORT=3333
```

Set `canWrite` to false for a read-only grant. Additional entries may point at the same user ID with distinct tokens. Duplicate tokens disable authentication. The STDIO child verifies `REGEXILE_MCP_TOKEN` against the server-side allowlist. Local HTTP verifies an Authorization Bearer token on every request. The web login uses the same identity map. Restart the processes after rotating credentials.

* `npm run dev` starts the web app. Unlock the private workspace using the matching key.
* `npm run mcp:http` starts Streamable HTTP at `http://127.0.0.1:3333/mcp` on loopback. The process listens only on loopback, including when used behind a reverse proxy.
* `npm run --silent mcp:stdio` waits for a client on stdin. A client normally starts the child itself. Use the direct Node command below so npm banners cannot enter the protocol stream.

Both transports support 2025-era initialize and the [2026-07-28 protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports) via the [official TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk). HTTP is stateless. No server-side MCP session or subscription is needed. GET and DELETE on the authenticated tool endpoint return 405. All responses use private, no-store. The server rejects unexpected Host and Origin, queries on /mcp, compressed bodies and input over 4 MiB. Each tool call has a 1,024-element argument limit and specific field limits. Successful structured results are bounded to 128 KiB or 4 MiB for exports. Use a smaller page, narrower field or web export when needed.

## Codex clients

The [Codex MCP guide](https://developers.openai.com/codex/mcp) describes project or user `config.toml`. Choose one transport. For STDIO set the absolute checkout directory so both processes resolve the local database consistently. This example uses the Node runtime already on the client's PATH.

```toml
[mcp_servers.regexile]
command = "node"
args = ["--env-file-if-exists=.env.local", "--import", "tsx", "src/mcp/stdio.ts"]
cwd = "C:/path/to/regexile"
startup_timeout_sec = 30
tool_timeout_sec = 45
```

For local HTTP start the server separately. Make `REGEXILE_MCP_TOKEN` available in the environment of the client process. The TOML entry names that variable and contains no token value.

```toml
[mcp_servers.regexile]
url = "http://127.0.0.1:3333/mcp"
bearer_token_env_var = "REGEXILE_MCP_TOKEN"
tool_timeout_sec = 45
```

Use `codex mcp list` or the connected client's MCP settings to review discovery. For a hosted OAuth endpoint use its HTTPS URL instead, omit the static bearer configuration and use `codex mcp login regexile` with the approved issuer.

## Hosted HTTP and ChatGPT

[ChatGPT web](https://learn.chatgpt.com/docs/extend/mcp) uses remote tools through a plugin. It cannot load a local Codex configuration. The hosted option here is a protected MCP resource with a separate OAuth 2.1 issuer. Do not expose the local token endpoint. Configure a durable database shared with the web deployment and run the Node service behind an HTTPS reverse proxy on the same machine. Preserve the public Host, Origin when present, Authorization and MCP headers. Do not cache responses or log request bodies, credentials or exports. Publish only /mcp and the resource metadata paths. Apply rate limits at the proxy.

```dotenv
REGEXILE_MCP_ORIGIN=https://mcp.example.com
REGEXILE_MCP_ISSUER=https://login.example.com/
REGEXILE_MCP_JWKS_URL=https://login.example.com/.well-known/jwks.json
REGEXILE_MCP_SUBJECTS='[{"sub":"<issuer-subject>","userId":"player","canWrite":true}]'
```

All four settings are required together. The issuer must exactly match the signed issuer claim, including any trailing slash. The origin has no path or trailing slash. HTTP switches exclusively to OAuth when configured. The subject mapping is an administrator's allowlist for that issuer. Map to an existing web user ID to share its workspace. OAuth subjects have their own maximum grant. A write requires both the grant and the write scope.

1. Configure [OAuth discovery and PKCE S256](https://developers.openai.com/plugins/build/auth) at an approved issuer with supported client registration or a predefined client. Use the precise callback URI shown by the client. Require signed JWT access tokens with type `at+jwt`, ES256, RS256 or PS256, `iss`, `sub`, `iat`, `exp`, audience equal to `https://mcp.example.com/mcp`, and a space-separated `scope`. Tokens expire after at most one hour here. Support the OAuth resource parameter. Require `regexile:read` for all tools and `regexile:write` in addition for saving. This OAuth setup is independent of GGG account access.
2. Check [protected resource discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization). GET `/.well-known/oauth-protected-resource/mcp` or `/.well-known/oauth-protected-resource` returns metadata. An unauthenticated request to /mcp must return 401 and a matching WWW-Authenticate challenge. Check issuer metadata, TLS, scopes, revocation policy and redirect allowlist with the operator. Access tokens are verified locally using the configured JWKS. The resource cannot detect an issuer-side revocation before expiration without an additional revocation mechanism.
3. In an authorized workspace follow [Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt). Add a custom MCP server under Plugins, choose the HTTPS endpoint with /mcp, configure OAuth, review discovered tools, then create and install the private plugin. Confirm the identity before testing a write. Web access, issuer registration and publication require external configuration and were not performed during local tests.

## Tool reference

The SDK advertises strict Zod input schemas and validated structured output. A successful result carries `schemaVersion`, `game`, `action` and `data`. Request `list_workspace` first for current IDs and revision. A stale write fails with CONFLICT. Inspect the changed record before retrying. Treat imported names and fields as untrusted text.

| Tool | Purpose |
| --- | --- |
| `get_capabilities` | Check patch target, reviewed dataset, imports, exports and engine availability. |
| `search_catalog` | Look up guide slugs and canonical regex IDs by query. |
| `compose_regex` | Supply entryIds, optional minimums, mode and item text to generate and test a filter. |
| `get_farm`, `check_farm` | Inspect a recipe and check a Waystone and tablets against it. |
| `get_economy` | Read a [historical currency reference](economy.md) by exact league, direction and optional UTC Unix hour. |
| `list_workspace`, `get_context` | List snapshots, items, plans or sessions. Read selected fields with offset and limit. Use candidates or sessions without snapshotId to read item text or the saved farm inputs and revision. Verify currentRecipe before running check_farm against current rules. |
| `preview_build` | Validate supplied XML, share code or a public pobb.in link and inspect linked contexts. For links, pass providerDigest with the URL when saving. |
| `save_snapshot` | Write a new snapshot after confirming selection, kind and name. |
| `save_item` | Add a candidate from explicitly supplied English item text. |
| `diff_snapshots` | Compare two immutable selections. |
| `compare_items`, `simulate_items` | Compare simultaneous slot swaps and query the PoB2 engine or an explicit limitation. |
| `save_plan` | Propose or update a plan with snapshot, swaps, reasons, status and revision. Mark owned pieces with owned on the swap. Send the entire draft on update. |
| `export_context` | Export summary, selected plan, .build projection or PoB2 format with included and omitted fields. |

For **get_context**, start with `summary`. Follow the returned `nextOffset` until it is null. A page may contain fewer than the requested number of rows to fit the response limit. A single oversized group can still require the web inspector. Use `tree` for the original allocation list and `passives` for node IDs, weapon sets, jewel links and overrides. A row marked `unresolvedAssignment` is only a reference outside the allocated list. Do not count it as an allocated node. The `configuration` field distinguishes explicit inputs from placeholders and custom modifiers. Simulation carries the source snapshot and active context even when the engine cannot return metrics.

Read `needsReview` before using a saved plan. A historical impact is returned as null. Refresh and compare its inputs again before requesting an explicit update. Exporting a snapshot summary includes equipped bases and up to ten plan IDs, titles, statuses and review flags. Adding `planId` includes that proposal's rationale, dependencies, costs and shopping list. Keep the summary private until it has been reviewed. Full workspace backup, activation and access to a stored source for duplication are web operations.

To test manually, ask the client to inspect the current snapshot and named candidate, compare a proposed swap and explain unknowns. After reviewing the proposal, authorize one save with the current revision. Refresh the web workspace and compare the plan ID and status. Open another conversation and ask for the active build and pending plans. Verify that an unapproved change is not made. For a client without MCP, export the selective summary from the web workspace and review it before sharing.

## Reproduction and source review

`node --import tsx --test "tests/mcp/*.test.ts"` starts isolated clients and servers with random temporary credentials and a disposable database. The real-service test exercises STDIO initialize, HTTP legacy and modern discovery, real reads and writes across both transports, a stale concurrent revision, a read-only token and another user's IDs. It uses a synthetic PoB2 file and disables engine execution to check the offline result. The access tests separately verify signed JWTs using ephemeral local keys, host/origin checks, metadata, input size and permission enforcement. These checks do not validate an external identity provider, deployed TLS, a personal Codex installation or ChatGPT web.

[POEMCP at 6a32298](https://github.com/shalayiding/POEMCP/tree/6a32298c0ac1229fa52c99720bef0cd8fd70dfac) was reviewed on 12 December 2026. Its [README](https://github.com/shalayiding/POEMCP/blob/6a32298c0ac1229fa52c99720bef0cd8fd70dfac/README.md#L262) describes personal non-commercial use. No reuse license was found in the root or project manifest. Its [passive data source](https://github.com/shalayiding/POEMCP/blob/6a32298c0ac1229fa52c99720bef0cd8fd70dfac/scrapers/player/passives.py#L7) targets the older game, the [path calculation](https://github.com/shalayiding/POEMCP/blob/6a32298c0ac1229fa52c99720bef0cd8fd70dfac/scrapers/player/passives.py#L333-L335) picks the first spec, and [slot collection](https://github.com/shalayiding/POEMCP/blob/6a32298c0ac1229fa52c99720bef0cd8fd70dfac/scrapers/player/pob.py#L309-L321) combines item sets. Regexile uses its own selected PoE2 context. No POEMCP code was copied, installed or executed.
