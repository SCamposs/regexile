import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { characterCommand, characterOutputSchema } from "../../src/companion/character-state";

for (const mode of ["legacy", "auto"] as const) {
  test("companion STDIO scopes access to the approved active character, " + mode, async t => {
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
    assert.deepEqual(tools.map(tool => tool.name), [
      "get_current_character", "analyze_current_build", "simulate_gear_swap", "publish_build_recommendations",
    ]);
    assert.equal(tools[0].annotations?.readOnlyHint, true);
    const read = async () => {
      const result = await client.callTool({ name: "get_current_character", arguments: {} });
      assert.ok(!result.isError);
      return characterOutputSchema.parse(result.structuredContent);
    };
    const empty = { game: "PoE2", access: "disabled", character: null };
    assert.deepEqual(await read(), empty);
    assert.equal((await client.callTool({name:"analyze_current_build",arguments:{}})).isError,true);
    const {activeId:profileId}=await characterCommand({ action:"characterCreate",label:"QA_One" });
    await characterCommand({ action:"characterAccess",enabled:true });
    const initial=await read();
    assert.equal(initial?.access,"granted");
    const text=JSON.stringify({name:"Guide",ascendancy:"Ranger1",inventory_slots:[],passives:[{id:"projectiles15"}],skills:[]});
    await characterCommand({action:"characterSetFocus",profileId,text});
    assert.equal((await read()).character?.focus?.label,"Guide");
    assert.doesNotMatch(JSON.stringify(await read()),/profiles|observedName|LOCALAPPDATA/);
    const invalid = await client.callTool({ name: "get_current_character", arguments: { path: "Client.txt" } });
    assert.equal(invalid.isError, true);
    await characterCommand({ action:"characterAccess",enabled:false });
    assert.deepEqual(await read(), empty);
    await characterCommand({ action:"characterAccess",enabled:true });
    const path = join(root,"Regexile","Companion","characters.json");
    await writeFile(path, "Unapproved edit");
    assert.deepEqual(await read(), { game:"PoE2",access:"unavailable",character:null });
  });
}
