import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const linux = process.platform === "linux";
const folder = resolve(process.argv[2] ?? (linux ? "build/companion-linux" : "build/companion-managed"));
const executable = linux ? "regexile-companion" : "Regexile Companion.exe";
const nodeRuntime = linux ? join(folder,"node") : process.execPath;
const scratch = mkdtempSync(join(tmpdir(), "regexile-companion-v2-"));
const local = { LOCALAPPDATA: scratch };
const env = {...process.env,...local,NODE_OPTIONS:"",REGEXILE_ENGINE_ROOT:join(folder,"engine")};
const hidden = { cwd: process.cwd(), env, windowsHide:true, timeout:105000, encoding:"utf8", maxBuffer:2*1024*1024 };

function bridgeReply(message) {
  const result = spawnSync(nodeRuntime,[join(folder,"bridge.cjs")], {...hidden,input:JSON.stringify(message)});
  assert.equal(result.status,0,result.error?.message ?? result.stderr);
  return JSON.parse(result.stdout);
}

function request(message) {
  const reply=bridgeReply(message);
  assert.equal(reply.ok,true,reply.message);
  return reply;
}

const client=new Client({name:"regexile-check",version:"2.0.0"});
const refreshClients=[];
const contextTools=["get_build_context","inspect_skill_groups","inspect_loadout","compare_build_focus","inspect_passive_nodes",
  "simulate_equipment_set","rank_gear_candidates","simulate_gem_changes","simulate_passive_plan",
  "list_collected_items","inspect_collected_item","compare_collected_items",
  "get_currency_rates","get_price_history","evaluate_upgrade_cost","optimize_upgrade_budget","analyze_build_transition"];

// Check the actual tools/list payload after SDK conversion, including nested
// output schemas. Runtime-only refinements must not leak JS-specific patterns.
async function checkDiscovery(peer) {
  const {tools}=await peer.listTools();
  function visit(schema,path) {
    if (!schema || typeof schema!=="object") return;
    if (typeof schema.pattern==="string") {
      assert.doesNotMatch(schema.pattern,/\\[pP]\{/,path);
      assert.doesNotThrow(()=>new RegExp(schema.pattern,"u"),path);
    }
    if (schema.type==="array") assert.ok(schema.items && typeof schema.items==="object",path);
    for(const [key,value] of Object.entries(schema)) visit(value,path+"."+key);
  }
  for(const tool of tools) {
    assert.match(tool.name,/^[A-Za-z0-9_-]{1,64}$/);
    assert.ok(tool.description?.trim());
    assert.equal(typeof tool.annotations?.readOnlyHint,"boolean");
    for(const key of ["inputSchema","outputSchema"]) {
      if(key==="outputSchema" && !tool[key]) continue;
      assert.equal(tool[key]?.type,"object",tool.name);
      visit(tool[key],tool.name+"."+key);
    }
  }
  return tools.map(tool=>tool.name);
}

async function checkManagedRefresh(profileId, code, improved) {
  const installation=join(scratch,"PoB fixture");
  const launcher=join(installation,"Path of Building-PoE2.exe");
  const peer=join(scratch,"pob-peer.json");
  const preload=join(scratch,"pob-peer.cjs");
  mkdirSync(join(installation,"Modules"),{recursive:true});
  copyFileSync(process.execPath,launcher);
  writeFileSync(join(installation,"Launch.lua"),'APP_NAME="Path of Building (PoE2)"\nfunction launch:OnFrame() end\n');
  writeFileSync(preload,`
    if (process.env.REGEXILE_POB_BACKGROUND) void (async () => {
      const {readFileSync}=require("node:fs"), {join}=require("node:path");
      const ticket=JSON.parse(readFileSync(join(process.env.LOCALAPPDATA,"Regexile","Companion","pob-background-request.json")));
      const response=JSON.parse(readFileSync(${JSON.stringify(peer)}));
      const endpoint="http://127.0.0.1:"+ticket.port;
      const headers={Authorization:"Bearer "+ticket.key};
      const {name}=await (await fetch(endpoint+"/request",{headers})).json();
      if(response.authorize) {
        await fetch(endpoint+"/authorize",{method:"POST",headers,body:"account:profile"});
        return;
      }
      await fetch(endpoint+"/reply",{method:"POST",headers,body:JSON.stringify({name,league:"Standard",code:response.code})});
      await new Promise(resolve=>setTimeout(resolve,2000));
    })();
  `);
  request({action:"pobInstall",exe:launcher});
  const plugin=join(installation,"Modules","RegexileLink.lua");
  const packaged=readFileSync(plugin,"utf8");
  assert.ok(!packaged.includes("\r"),"Ship the bridge with LF line endings");
  const previous=packaged.replace(/\n/g,"\r\n");
  writeFileSync(plugin,previous);
  request({action:"pobInstall",exe:launcher});
  assert.equal(readFileSync(plugin,"utf8"),previous);
  request({action:"characterRefreshAccess",enabled:true});
  for(const remote of [false,true]) {
    const peerClient=new Client({name:"regexile-test-refresh",version:"1.0.0"});
    refreshClients.push(peerClient);
    await peerClient.connect(new StdioClientTransport({
      command:nodeRuntime,args:[join(folder,"mcp.cjs"),...(remote?["--remote",profileId]:[])],
      env:{...local,NODE_OPTIONS:`--require "${preload.replaceAll("\\","/")}"`},
    }));
    writeFileSync(peer,JSON.stringify({code:remote?improved:code}));
    const read=async()=>(await peerClient.callTool({name:"get_current_character",arguments:{}})).structuredContent.character.reference;
    const before=await read();
    const refresh=()=>peerClient.callTool({name:"refresh_current_build",arguments:{}});
    const updated=await refresh();
    assert.ok(!updated.isError,updated.content[0]?.text);
    const after=await read();
    assert.equal(JSON.parse(updated.content[0].text).importedAt,after.capturedAt);
    assert.notDeepEqual(after.equipment,before.equipment);
    writeFileSync(peer,JSON.stringify({authorize:true}));
    const login=await refresh();
    assert.ok(login.isError);
    assert.match(login.content[0].text,/precisa entrar na conta/);
    assert.deepEqual(await read(),after);
  }
}

async function simulatedRefresh(profileId,code) {
  const child=spawn(nodeRuntime,[join(folder,"bridge.cjs")],{env,windowsHide:true,stdio:["pipe","pipe","ignore"]});
  let stdout="";
  child.stdout.setEncoding("utf8").on("data",chunk=>{stdout+=chunk;});
  const ended=new Promise((resolve,reject)=>{
    child.once("error",reject);
    child.once("close",status=>resolve(status));
  });
  void ended.catch(()=>{});
  child.stdin.end(JSON.stringify({action:"pobRefresh",profileId}));
  try {
    const ticket=join(scratch,"Regexile","Companion","pob-request.json");
    let info;
    for(let i=0;i<80 && !info;i++) {
      try { info=JSON.parse(readFileSync(ticket,"utf8")); }
      catch { await delay(25); }
    }
    assert.ok(info,"PoB2 refresh must advertise a local rendezvous");
    const origin="http://127.0.0.1:"+info.port;
    const headers={Authorization:"Bearer "+info.key};
    const request=await (await fetch(origin+"/request",{headers})).json();
    assert.deepEqual(request,{version:1,name:"QA_One"});
    await fetch(origin+"/reply",{method:"POST",headers,body:JSON.stringify({name:request.name,league:"Standard",code})});
    assert.equal(await ended,0);
    assert.equal(JSON.parse(stdout).ok,true,stdout);
  } finally {
    if(child.exitCode===null) child.kill();
    await ended.catch(()=>{});
  }
}
try {
  if (process.platform === "win32") {
    // Node-only fixtures use different pipe buffering than the packaged .NET Framework host.
    const probe = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-File",
      resolve("tests/companion/host-import.ps1"), "-Package", folder], { ...hidden, timeout: 45000 });
    assert.equal(probe.status, 0, probe.error?.message ?? (probe.stderr || probe.stdout));
    console.log(probe.stdout.trim());
  }
  const platformFiles = linux ? ["pob/pob.py","pob/import.lua","engine/pob2","engine/LICENSE-Lua-cURL","engine/LICENSE-LuaSocket","engine/LICENSE-curl","pob/regexile-link.lua","node","NODE-LICENSE.txt","engine/regexile-engine","tunnel/tunnel-client-runtime"] :
    ["WebView2Loader.dll","WebView2-LICENSE.txt"];
  for (const artifact of [executable,...platformFiles,"ui/index.html","ui/app.js","ui/app.css",
    "THIRD-PARTY-NOTICES.txt","GAME-ASSET-SOURCES.md","engine/LICENSE.md",
    "ui/fonts/dignitary-grandeur-LICENSE.txt"])
    assert.ok(existsSync(join(folder,artifact)), "Missing packaged file: "+artifact);
  const notices=readFileSync(join(folder,"THIRD-PARTY-NOTICES.txt"),"utf8");
  for(const name of ["react","saxes","@base-ui/react","@modelcontextprotocol/server"])
    assert.ok(notices.includes(`### ${name}@`), "Missing bundled license: "+name);
  const localPaths=[process.cwd(),process.cwd().replaceAll("\\","/")];
  for(const binary of [executable,"mcp.cjs","bridge.cjs","ui/app.js"]) {
    const data=readFileSync(join(folder,binary));
    for(const path of localPaths) for(const encoding of ["utf8","utf16le"])
      assert.ok(!data.includes(Buffer.from(path,encoding)),"Build contains the local checkout path: "+binary);
  }
  const created=request({action:"characterCreate",label:"Deadeye Sintética"});
  const catalog=request({action:"mcp.catalog"});
  assert.equal(catalog.local.length,32);
  assert.equal(catalog.remote.length,27);
  assert.ok(catalog.remote.includes("simulate_passive_plan"));
  assert.ok(!catalog.remote.includes("get_build_history"));
  assert.equal(created.accessEnabled,false);
  assert.ok(created.activeId);
  await client.connect(new StdioClientTransport({
    command:nodeRuntime,args:[join(folder,"mcp.cjs")],cwd:process.cwd(),env:local,
  }));
  assert.deepEqual(await checkDiscovery(client),[
    "get_current_character","refresh_current_build","search_passive_nodes","preview_passive_plan","publish_passive_plan","get_item_details","get_build_changes","preview_build_changes","propose_build_changes",
    "propose_build_undo","analyze_current_build","simulate_gear_swap","publish_build_recommendations",...contextTools,"get_build_history","publish_gear_priorities",
  ]);
  const read=async()=> (await client.callTool({name:"get_current_character",arguments:{}})).structuredContent;
  assert.equal((await read()).access,"disabled");
  request({action:"characterAccess",enabled:true});
  const code=deflateSync(readFileSync("tests/pob/ice-shot.xml")).toString("base64url");
  request({action:"characterImport",profileId:created.activeId,text:code});
  const imported=(await read()).character;
  assert.match(imported.reference.sheet,/Deadeye/i);
  assert.equal(bridgeReply({action:"characterImport",profileId:created.activeId,text:"código incompleto"}).ok,false);
  assert.deepEqual((await read()).character.reference,imported.reference);
  request({action:"characterPobLink",profileId:created.activeId,name:"QA_One"});
  const improved=deflateSync(readFileSync("tests/pob/ice-upgrade.xml")).toString("base64url");
  await simulatedRefresh(created.activeId,improved);
  const refreshed=(await read()).character;
  assert.notDeepEqual(refreshed.reference.equipment,imported.reference.equipment);
  assert.equal("pobCharacter" in refreshed,false);
  assert.equal("buildInput" in refreshed,false);

  const analysis=request({action:"build.analysis",profileId:created.activeId});
  assert.equal(analysis.version,"0.28.0");
  assert.equal(analysis.skill,"Ice Shot");
  assert.ok(Number.isFinite(analysis.metrics?.Life),analysis.metricsError);
  const context={profileId:created.activeId,importedAt:analysis.importedAt,skillKey:analysis.skillKey};
  const replacement="Rarity: Rare\nFixture Hood\nShabby Hood\nItem Level: 44\n+80 to maximum Life";
  const comparison=request({action:"build.compare",...context,slot:"Helmet",raw:replacement});
  const call=async(name,args={})=>{
    const reply=await client.callTool({name,arguments:args});
    assert.ok(!reply.isError,reply.content[0]?.text);
    return JSON.parse(reply.content[0].text);
  };
  assert.equal((await call("get_item_details",{key:"slot:Helmet"})).details.base,"Shabby Hood");
  request({action:"characterEditsAccess",enabled:true});
  const change=await call("propose_build_changes",{revision:analysis.effectiveRevision,requestId:randomUUID(),
    changes:[{target:{kind:"gear",slot:"Helmet"},raw:replacement}]});
  assert.equal((await call("get_build_changes")).revision,analysis.effectiveRevision);
  assert.equal(change.status,"awaiting_local_approval");
  request({action:"buildApprove",profileId:created.activeId,id:change.requestId,revision:change.revision});
  const applied=request({action:"build.analysis",...context});
  assert.equal(applied.gear.find(item=>item.slot==="Helmet")?.corrected,true);
  assert.ok(comparison.after.Life>analysis.metrics.Life);
  assert.equal(applied.metrics?.Life,comparison.after.Life,applied.metricsError);
  assert.equal(bridgeReply({action:"build.analysis",...context,effectiveRevision:analysis.effectiveRevision}).ok,false);
  request({action:"buildUndo",profileId:created.activeId,id:change.requestId,revision:applied.effectiveRevision});
  assert.equal(request({action:"build.analysis",...context}).metrics?.Life,analysis.metrics.Life);
  const tree=request({action:"build.tree",...context,budget:3,objective:"damage"});
  assert.equal(tree.status,"calculated",tree.reason);
  assert.ok(tree.paths.length);
  const layout=JSON.parse(readFileSync(join(folder,"ui/game-assets/poe2-pob-tree-1-0.json"),"utf8"));
  assert.equal(layout.source,"pob2");
  assert.ok(Object.keys(layout.arcs).length>0);
  const positions=new Map(layout.nodes.map(node=>[node.id,node]));
  for (const path of tree.paths) {
    assert.ok(path.points<=3&&path.path.length===path.points+1);
    for (let i=1;i<path.path.length;i++) {
      const from=positions.get(path.path[i-1]);
      const to=positions.get(path.path[i]);
      assert.ok(from?.out.includes(to?.id)||to?.out.includes(from?.id),"Recommended edge missing from the packaged PoB2 tree");
    }
  }
  const focusText=JSON.stringify({name:"Ice Shot target",ascendancy:"Ranger1",inventory_slots:[],passives:[{id:"projectiles15"}],skills:[]});
  request({action:"characterSetFocus",profileId:created.activeId,text:focusText});
  const suggestion=await client.callTool({name:"analyze_current_build",arguments:{budget:3}});
  assert.ok(!suggestion.isError,suggestion.content[0]?.text);
  const {revision,paths,focus}=JSON.parse(suggestion.content[0].text);
  assert.equal(paths.status,"calculated");
  assert.equal(focus.label,"Ice Shot target");
  const report={revision,summary:"Compare elmos com vida e resistência.",passives:[
    {nodeId:paths.paths[0].nodeId,name:"Passiva de teste",reason:"Caminho calculado com o motor local."},
  ],gear:[{slot:"Helmet",upgrade:"Vida e resistência",reason:"Preserve o cenário simulado."}]};
  const publish=()=>client.callTool({name:"publish_build_recommendations",arguments:report});
  assert.ok(!(await publish()).isError);
  assert.equal(request({action:"recommendations.read"}).report?.summary,report.summary);
  const node=paths.paths[0];
  const priorities=[{nodeId:node.nodeId,reason:"Prioridade de defesa após comparar rotas."}];
  const planInput={revision,strategy:"independent",pointBudget:5,priorities};
  const baseline=request({action:"characterState"}).active;
  const scope={profileId:baseline.id,effectiveRevision:baseline.effectiveRevision};
  assert.equal((await call("get_build_context")).revision,revision);
  assert.ok((await call("inspect_skill_groups",{revision})).groups.length);
  assert.ok((await call("inspect_loadout",{revision})).items.length);
  assert.ok((await call("compare_build_focus",{revision})).gear.length);
  assert.ok((await call("inspect_passive_nodes",{revision,ids:[node.nodeId]})).nodes[0].known);
  const candidate={slot:"Helmet",item:replacement};
  assert.ok((await call("simulate_equipment_set",{revision,swaps:[candidate]})).delta.Life>0);
  const ranking=await call("rank_gear_candidates",{revision,metric:"Life",
    candidates:[candidate,{...candidate,item:replacement.replace("+80","+90")}]});
  assert.deepEqual(ranking.ranked.map(v=>v.index),[2,1]);
  assert.equal((await call("simulate_gem_changes",{revision,edits:[{socket:1,level:10}]})).skill,"Ice Shot");
  const simulated=await call("simulate_passive_plan",{...planInput,travelAttribute:"Dexterity"});
  assert.ok(simulated.nodes.includes(node.nodeId));
  assert.equal(simulated.saved,false);
  assert.equal((await client.callTool({name:"inspect_loadout",arguments:{revision:randomUUID()}})).isError,true);
  assert.deepEqual(request({action:"characterState"}).active,baseline);
  request({action:"history.save",...scope,slot:"Helmet",raw:replacement,skill:analysis.skill,skillKey:analysis.skillKey});
  assert.equal((await call("get_build_history",{revision})).upgrades.length,1);
  const saved=request({action:"build.history",...scope});
  request({action:"history.remove",...scope,id:saved.upgrades[0].id});
  assert.equal((await call("get_build_history",{revision})).upgrades.length,0);
  for(const raw of [replacement,replacement.replace("+80","+90")])
    request({action:"collection.add",...scope,slot:"Helmet",raw,price:"3 div",trade:"https://www.pathofexile.com/trade2/search/poe2/Standard/test"});
  const collection=await call("list_collected_items",{revision});
  assert.equal(collection.items.length,2);
  assert.ok(!JSON.stringify(collection).includes("pathofexile"));
  const ids=collection.items.map(i=>i.id);
  assert.ok((await call("inspect_collected_item",{revision,id:ids[0]})).details);
  const result=await call("compare_collected_items",{revision,ids,metric:"Life"});
  assert.deepEqual(result.ranked.map(i=>i.id),ids);
  const funds={revision,league:"Standard",currency:"div"};
  const priceList=await call("evaluate_upgrade_cost",{...funds,ids});
  assert.deepEqual(priceList.prices.map(p=>p.cost),[3,3]);
  const low=await call("optimize_upgrade_budget",{...funds,ids,budget:2,objective:"maps"});
  assert.equal(low.recommended,null);
  assert.equal(low.excluded.length,3);
  const transition=await call("analyze_build_transition",{revision,ids});
  assert.equal(transition.metric,"AverageHit");
  assert.equal(transition.ranked.length+transition.excluded.length,3);
  for(const id of ids) request({action:"collection.remove",...scope,id});
  assert.equal((await client.callTool({name:"compare_collected_items",arguments:{revision,ids,metric:"Life"}})).isError,true);
  const preview=await call("preview_passive_plan",planInput);
  assert.equal(preview.saved,false);
  assert.equal(preview.canPublishPlan,false);
  assert.equal(preview.points,preview.priorities.at(-1).cumulativePoints);
  assert.equal(request({action:"characterState"}).passivePlan,null);
  const deniedPlan=await client.callTool({name:"publish_passive_plan",arguments:planInput});
  assert.equal(deniedPlan.isError,true);
  assert.match(deniedPlan.content[0].text,/Autorize Sugestões na árvore/);
  request({action:"characterPassivePlanAccess",enabled:true});
  const plan=await call("publish_passive_plan",planInput);
  assert.equal(plan.simulation,"not_run");
  assert.equal(plan.priorities[0].path.at(-1),node.nodeId);
  assert.equal(request({action:"characterState"}).passivePlan.points,plan.priorities[0].path.length-1);
  const remotePlanClient=new Client({name:"regexile-remote-plan",version:"1.0.0"});
  refreshClients.push(remotePlanClient);
  await remotePlanClient.connect(new StdioClientTransport({
    command:nodeRuntime,args:[join(folder,"mcp.cjs"),"--remote",created.activeId],cwd:process.cwd(),env:local,
  }));
  assert.deepEqual(await checkDiscovery(remotePlanClient),[
    "get_current_character","refresh_current_build","search_passive_nodes","preview_passive_plan","publish_passive_plan",
    "get_item_details","get_build_changes","analyze_current_build","simulate_gear_swap",...contextTools,"publish_gear_priorities",
  ]);
  const search=await remotePlanClient.callTool({name:"search_passive_nodes",arguments:{query:`#${node.nodeId}`}});
  assert.ok(!search.isError,search.content[0]?.text);
  const remoteResult=JSON.parse(search.content[0].text);
  assert.equal(remoteResult.canPublishPlan,true);
  assert.equal(remoteResult.nodes[0].id,node.nodeId);
  const postGear=()=>remotePlanClient.callTool({name:"publish_gear_priorities",arguments:{
    revision:remoteResult.revision,strategy:"independent",gear:[{slot:"Helmet",upgrade:"Mais vida",reason:"Teste do elmo."}],
  }});
  assert.equal((await postGear()).isError,true);
  request({action:"characterGearPlanAccess",profileId:created.activeId,enabled:true});
  const gearSaved=await postGear();
  assert.ok(!gearSaved.isError,gearSaved.content[0]?.text);
  const inspected=request({action:"build.equipment",...scope});
  assert.equal(inspected.priorities[0].slot,"Helmet");
  assert.equal(inspected.imagesEnabled,true);
  request({action:"build.artPreference",...scope,enabled:false});
  assert.equal(request({action:"build.equipment",...scope}).imagesEnabled,false);
  request({action:"characterGearPlanAccess",profileId:created.activeId,enabled:false});
  assert.equal((await postGear()).isError,true);
  for (const name of ["preview_passive_plan","publish_passive_plan"]) {
    const invalid=await remotePlanClient.callTool({name,arguments:{...planInput,revision:remoteResult.revision,
      priorities:[{nodeId:node.nodeId,reason:"Teste\u200boculto"}]}});
    assert.equal(invalid.isError,true,"Reject hidden formatting in "+name);
  }
  const remoteSaved=await remotePlanClient.callTool({name:"publish_passive_plan",arguments:{...planInput,revision:remoteResult.revision}});
  assert.ok(!remoteSaved.isError,remoteSaved.content[0]?.text);
  assert.deepEqual(request({action:"characterState"}).passivePlan.priorities[0].path,
    JSON.parse(remoteSaved.content[0].text).priorities[0].path);
  request({action:"characterClearFocus",profileId:created.activeId});
  assert.equal(request({action:"characterState"}).passivePlan,null);
  assert.equal((await publish()).isError,true);
  if (!linux) await checkManagedRefresh(created.activeId,code,improved);

  // A curse grants two damaging skills. Zenith supports only those skills.
  const gems=[
    ["Gem/SkillGemElementalWeakness","ElementalWeaknessPlayer","ElementalWeakness"],
    ["Gem/SupportGemDoedresUndoing","SupportDoedresUndoingPlayer","DoedresUndoingSupport"],
    ["Gems/SupportGemImpendingDoomTwo","SupportImpendingDoomTwoPlayer","ImpendingDoomTwoSupport"],
    ["Gem/SupportGemZenithTwo","SupportZenithPlayerTwo","ZenithSupportTwo"],
  ].map(([gem,skill,variant])=>`<Gem enabled="true" gemId="Metadata/Items/${gem}" skillId="${skill}" variantId="${variant}" level="1" quality="0"/>`).join("");
  const curse=readFileSync("tests/pob/ice-shot.xml","utf8")
    .replace(/<Skill [^>]*label="Shards"[^>]*>[\s\S]*?<\/Skill>/,`<Skill enabled="true" mainActiveSkill="1">${gems}</Skill>`);
  request({action:"characterImport",profileId:created.activeId,text:deflateSync(curse).toString("base64url")});
  request({action:"characterAccess",enabled:true});
  const group=request({action:"build.analysis",profileId:created.activeId});
  assert.equal(group.skill,"Elemental Weakness",group.metricsError);
  assert.deepEqual(group.effects.filter(effect=>effect.supports.some(s=>s.name==="Zenith II")).map(e=>e.name),
    ["Dark Consequences","Doom Blast"]);
  const doom=group.effects.find(effect=>effect.name==="Doom Blast");
  const selected=await call("analyze_current_build",{skillKey:doom.skillKey,budget:1});
  assert.equal(selected.analysis.skill,"Doom Blast",selected.analysis.metricsError);
  assert.ok(selected.analysis.metrics.AverageHit>0);
  const swap=await call("simulate_gear_swap",{revision:selected.revision,skillKey:doom.skillKey,slot:"Helmet",item:replacement});
  assert.equal(swap.skill,"Doom Blast");
  assert.equal(request({action:"build.analysis",profileId:created.activeId}).skill,"Elemental Weakness");
  const stale=request({action:"build.analysis",profileId:created.activeId,skillKey:doom.skillKey.replace("@3:","@2:")});
  assert.equal(stale.metrics,null);
  // Two synthetic grants before the curse exercise both a weapon and an armour slot.
  // Removing the selected grant must fail even when an identical gem takes its index.
  const grant=(slot,id,base)=>`<Skill enabled="true" set1="true" mainActiveSkill="1" slot="${slot}" source="Item:${id}:${base}">
    <Gem enabled="true" gemId="Metadata/Items/Gems/SkillGemGalvanicField" skillId="GalvanicFieldBuffPlayer" variantId="GalvanicField" level="1" quality="0"/>
  </Skill>`;
  const grantedItem=base=>`Rarity: NORMAL\n${base}\nItem Level: 44\nImplicits: 1\nGrants Skill: Level 10 Galvanic Field`;
  const withGrants=curse.replace('mainSocketGroup="1"','mainSocketGroup="3"')
    .replace(/<Item id="1">[\s\S]*?<\/Item>/,`<Item id="1">${grantedItem("Galvanic Wand")}</Item>`)
    .replace(/<Item id="2">[\s\S]*?<\/Item>/,`<Item id="2">${grantedItem("Shabby Hood")}</Item>`)
    .replace(`<Skill enabled="true" mainActiveSkill="1">${gems}`,match=>
      grant("Weapon 1",1,"Galvanic Wand")+grant("Helmet",2,"Shabby Hood")+match);
  assert.notEqual(withGrants,curse);
  request({action:"characterImport",profileId:created.activeId,text:deflateSync(withGrants).toString("base64url")});
  request({action:"characterAccess",enabled:true});
  const granted=await call("get_build_context");
  const gearContext={revision:granted.revision,skillKey:doom.skillKey};
  const weapon={slot:"Weapon 1",item:"Rarity: Normal\nWithered Wand\nItem Level: 44\nImplicits: 1\nGrants Skill: Level 10 Chaos Bolt"};
  const combined=await call("simulate_equipment_set",{...gearContext,swaps:[weapon,candidate]});
  assert.equal(combined.skill,"Doom Blast");
  assert.ok(combined.after.Life>combined.before.Life);
  const grantedKey=granted.skills.find(skill=>skill.group==="1").skillKey;
  const removed=await client.callTool({name:"simulate_gear_swap",arguments:{...gearContext,skillKey:grantedKey,...weapon}});
  assert.equal(removed.isError,true);
  assert.match(removed.content[0].text,/removed or replaced the selected skill group/);
  const retained=await call("simulate_gear_swap",{...gearContext,skillKey:grantedKey,slot:"Weapon 1",item:grantedItem("Galvanic Wand")});
  assert.equal(retained.skill,"Galvanic Field");
  assert.equal((await call("get_build_context")).revision,granted.revision);
  request({action:"characterAccess",enabled:false});
  assert.equal((await publish()).isError,true);
  assert.deepEqual(await read(),{game:"PoE2",access:"disabled",character:null});
  const other=request({action:"characterCreate",label:"Outro personagem"});
  request({action:"characterAccess",enabled:true});
  const remaining=request({action:"characterDelete",id:other.activeId});
  assert.equal(remaining.activeId,created.activeId);
  assert.deepEqual(await read(),{game:"PoE2",access:"disabled",character:null});
  assert.equal(request({action:"characterDelete",id:created.activeId}).active,null);
  assert.deepEqual(request({action:"characterState"}).profiles,[]);
  console.log(process.platform, "package, build focus, PoB2 refresh and passive simulation, packaged geometry, MCP and profile deletion.");
} finally {
  await Promise.all(refreshClients.map(peer=>peer.close()));
  await client.close();
  rmSync(scratch,{recursive:true,force:true});
}
