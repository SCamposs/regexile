import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { publishSheet, revokeSheet } from "../../src/companion/share";

for (const mode of ["legacy", "auto"] as const) {
  test("companion STDIO exposes only the approved snapshot, " + mode, async t => {
    const original = process.env.LOCALAPPDATA;
    const root = await mkdtemp(join(tmpdir(), "regexile-stdio-"));
    process.env.LOCALAPPDATA = root;
    const client = new Client({ name: "companion-test", version: "1.0" }, { versionNegotiation: { mode } });
    t.after(async () => {
      if (original === undefined) delete process.env.LOCALAPPDATA;
      else process.env.LOCALAPPDATA = original;
      await client.close();
      await rm(root, { recursive: true, force: true });
    });
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "src/companion/stdio.ts"],
      env: { LOCALAPPDATA: root },
    }));
    assert.equal(client.getServerVersion()?.name, "regexile-companion");
    const tools = (await client.listTools()).tools;
    assert.deepEqual(tools.map(tool => tool.name), ["get_current_character"]);
    assert.equal(tools[0].annotations?.readOnlyHint, true);
    const read = async () => {
      const result = await client.callTool({ name: "get_current_character", arguments: {} });
      assert.ok(!result.isError);
      return result.structuredContent;
    };
    const empty = { game: "PoE2", markdown: null };
    assert.deepEqual(await read(), empty);
    const markdown = "Última ficha aprovada";
    await publishSheet(markdown);
    assert.deepEqual(await read(), { game: "PoE2", markdown });
    const invalid = await client.callTool({ name: "get_current_character", arguments: { path: "Client.txt" } });
    assert.equal(invalid.isError, true);
    await revokeSheet();
    assert.deepEqual(await read(), empty);
    const path = await publishSheet("Outra ficha");
    await writeFile(path, "Unapproved edit");
    assert.deepEqual(await read(), empty);
  });
}
