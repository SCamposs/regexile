import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { characterCommand, characterOutputSchema } from "../../src/companion/character-state";

const contextTools=["get_build_context","inspect_skill_groups","inspect_loadout","compare_build_focus","inspect_passive_nodes",
  "simulate_equipment_set","rank_gear_candidates","simulate_gem_changes","simulate_passive_plan",
  "list_collected_items","inspect_collected_item","compare_collected_items",
  "get_currency_rates","get_price_history","evaluate_upgrade_cost","optimize_upgrade_budget","analyze_build_transition"];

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
      "get_current_character", "refresh_current_build", "search_passive_nodes", "preview_passive_plan", "publish_passive_plan", "get_item_details", "get_build_changes", "preview_build_changes", "propose_build_changes",
      "propose_build_undo", "analyze_current_build", "simulate_gear_swap", "publish_build_recommendations",...contextTools,"get_build_history","publish_gear_priorities",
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
    const denied = await client.callTool({name:"refresh_current_build",arguments:{}});
    assert.equal(denied.isError,true);
    assert.match(JSON.stringify(denied.content),/autorize Atualização pelo MCP/);
    await characterCommand({action:"characterRefreshAccess",enabled:true});
    const needsSetup = await client.callTool({name:"refresh_current_build",arguments:{}});
    assert.equal(needsSetup.isError,true);
    assert.match(JSON.stringify(needsSetup.content),process.platform==="linux" ? /Importe da conta ou vincule um XML/ : /Conecte uma instalação/);
    if (process.platform==="linux") {
      const linkedXml=join(root,"personagem.xml");
      const text=await readFile("tests/pob/ice-shot.xml","utf8");
      await writeFile(linkedXml,text);
      await characterCommand({action:"characterImport",profileId,text,linkedXml});
      const refresh=()=>client.callTool({name:"refresh_current_build",arguments:{}});
      assert.equal((await refresh()).isError,true,"linking a new file revokes the previous grant");
      await characterCommand({action:"characterRefreshAccess",enabled:true});
      await writeFile(linkedXml,await readFile("tests/pob/ice-upgrade.xml"));
      const previous=(await read()).character?.reference?.equipment;
      const updated=await refresh();
      assert.ok(!updated.isError,JSON.stringify(updated.content));
      assert.notDeepEqual((await read()).character?.reference?.equipment,previous);
      assert.ok(!JSON.stringify(await read()).includes(root));
      await writeFile(linkedXml,"incomplete");
      const before=await read();
      assert.equal((await refresh()).isError,true);
      assert.deepEqual(await read(),before);
    }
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

test("the remote process allows only the scoped, opted-in refresh and read tools", async t=>{
  const original=process.env.LOCALAPPDATA;
  const root=await mkdtemp(join(tmpdir(),"regexile-remote-stdio-"));
  process.env.LOCALAPPDATA=root;
  const client=new Client({name:"remote-fixture",version:"1.0"},{versionNegotiation:{mode:"auto"}});
  t.after(async ()=>{
    if(original===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=original;
    await client.close();
    await rm(root,{recursive:true,force:true});
  });
  const approved=await characterCommand({action:"characterCreate",label:"Remote_QA"});
  assert.equal(approved.analysisEnabled,false);
  assert.ok(approved.activeId);
  await client.connect(new StdioClientTransport({
    command:process.execPath,
    args:["--import","tsx","src/companion/stdio.ts","--remote",approved.activeId],
    env:{LOCALAPPDATA:root},
  }));
  const tools=(await client.listTools()).tools;
  assert.deepEqual(tools.map(tool=>tool.name),["get_current_character","refresh_current_build","search_passive_nodes","preview_passive_plan","publish_passive_plan","get_item_details","get_build_changes","analyze_current_build","simulate_gear_swap",...contextTools,"publish_gear_priorities"]);
  assert.ok(tools.every(tool=>tool.annotations?.readOnlyHint === !["refresh_current_build","publish_passive_plan","publish_gear_priorities"].includes(tool.name)));
  const read=async()=>characterOutputSchema.parse((await client.callTool({name:"get_current_character",arguments:{}})).structuredContent);
  assert.equal((await read()).character?.label,"Remote_QA");
  const profileId=approved.activeId;
  const text=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  await characterCommand({action:"characterImport",profileId,text});
  const getContext=async()=>{
    const response=await client.callTool({name:"get_build_context",arguments:{}});
    const block=response.content[0];
    if(block.type!=="text") throw new Error("Expected build context");
    return JSON.parse(block.text);
  };
  const initialContext=await getContext();
  assert.equal(initialContext.canPublishGear,false);
  assert.ok(initialContext.prioritySlots.includes("Helmet"));
  const publish=(revision:string,strategy="independent")=>client.callTool({name:"publish_gear_priorities",
    arguments:{revision,strategy,gear:[{slot:"Helmet",upgrade:"Improve life",reason:"Small roll"}]}});
  assert.equal((await publish(initialContext.revision)).isError,true);
  await characterCommand({action:"characterGearPlanAccess",profileId,enabled:true});
  assert.equal((await getContext()).canPublishGear,true);
  assert.notEqual((await publish(initialContext.revision)).isError,true);
  const changed=await characterCommand({action:"characterSetFocus",profileId,text});
  assert.equal(changed.gearPlanId,undefined);
  assert.equal((await publish(initialContext.revision)).isError,true);
  const renewed=await getContext();
  assert.ok(renewed.focusSlots.some((t:{slot:string})=>t.slot==="Helmet"));
  assert.notEqual((await publish(renewed.revision,"focus")).isError,true);
  await characterCommand({action:"characterGearPlanAccess",profileId,enabled:false});
  assert.equal((await publish(renewed.revision)).isError,true);
  assert.equal((await client.callTool({name:"refresh_current_build",arguments:{}})).isError,true);
  await characterCommand({action:"characterCreate",label:"Another_QA"});
  await characterCommand({action:"characterRefreshAccess",enabled:true});
  const wrongProfile=await client.callTool({name:"refresh_current_build",arguments:{}});
  assert.equal(wrongProfile.isError,true);
  assert.match(JSON.stringify(wrongProfile.content),/autorize Atualização pelo MCP/);
  assert.deepEqual(await read(),{game:"PoE2",access:"disabled",character:null});
  await characterCommand({action:"characterAccess",enabled:true});
  assert.equal((await read()).access,"disabled");
  await assert.rejects(client.callTool({name:"publish_build_recommendations",arguments:{}}), /Tool publish_build_recommendations not found/);
});

test("local proposal requires desktop approval while a remote reader sees the effective revision",async t=>{
  const original=process.env.LOCALAPPDATA;
  const folder=await mkdtemp(join(tmpdir(),"regexile-mcp-edit-"));
  process.env.LOCALAPPDATA=folder;
  const local=new Client({name:"local-edit-fixture",version:"1.0"});
  const remote=new Client({name:"remote-read-fixture",version:"1.0"});
  t.after(async()=>{
    if(original===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=original;
    await Promise.all([local.close(),remote.close()]);
    await rm(folder,{recursive:true,force:true});
  });
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"Shared fixture"});
  assert.ok(profileId);
  const text=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  await characterCommand({action:"characterImport",profileId,text});
  await characterCommand({action:"characterAccess",enabled:true});
  const transport=(extra:string[])=>new StdioClientTransport({
    command:process.execPath,args:["--import","tsx","src/companion/stdio.ts",...extra],env:{LOCALAPPDATA:folder},
  });
  await Promise.all([local.connect(transport([])),remote.connect(transport(["--remote",profileId]))]);
  const read=async()=>{
    const response=await remote.callTool({name:"get_item_details",arguments:{key:"slot:Helmet"}});
    assert.notEqual(response.isError,true);
    const first=response.content[0];
    assert.equal(first?.type,"text");
    if(first?.type!=="text") throw new Error("Missing detail text");
    return JSON.parse(first.text);
  };
  const before=await read();
  const args={revision:before.revision,requestId:randomUUID(),changes:[{target:{kind:"gear",slot:"Helmet"},
    raw:"Rarity: Rare\nFixture Hat\nShabby Hood\nItem Level: 44\n+40 to maximum Life"}]};
  const propose=()=>local.callTool({name:"propose_build_changes",arguments:args});
  assert.equal((await propose()).isError,true);
  await characterCommand({action:"characterEditsAccess",enabled:true});
  assert.notEqual((await propose()).isError,true);
  await assert.rejects(local.callTool({name:"buildApprove",arguments:{}}),/not found/);
  await assert.rejects(remote.callTool({name:"propose_build_changes",arguments:args}),/not found/);
  assert.deepEqual(await read(),before);
  await characterCommand({action:"buildApprove",id:args.requestId,profileId,revision:before.revision});
  const after=await read();
  assert.equal(after.details.name,"Fixture Hat");
  assert.notEqual(after.revision,before.revision);
  assert.equal((await remote.callTool({name:"get_item_details",arguments:{key:"slot:Helmet",revision:before.revision}})).isError,true);
});
