import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const folder = resolve(process.argv[2]??"build/companion-managed");
const scratch = mkdtempSync(join(tmpdir(), "regexile-companion-v2-"));
const local = { LOCALAPPDATA: scratch };
const env = {...process.env,...local,NODE_OPTIONS:"",REGEXILE_ENGINE_ROOT:join(folder,"engine")};
const hidden = { cwd: process.cwd(), env, windowsHide:true, timeout:30000, encoding:"utf8", maxBuffer:2*1024*1024 };

function bridgeReply(message) {
  const result = spawnSync(process.execPath,[join(folder,"bridge.cjs")], {...hidden,input:JSON.stringify(message)});
  assert.equal(result.status,0,result.error?.message ?? result.stderr);
  return JSON.parse(result.stdout);
}

function request(message) {
  const reply=bridgeReply(message);
  assert.equal(reply.ok,true,reply.message);
  return reply;
}

const client=new Client({name:"regexile-check",version:"2.0.0"});
async function simulatedRefresh(profileId,code) {
  const child=spawn(process.execPath,[join(folder,"bridge.cjs")],{env,windowsHide:true,stdio:["pipe","pipe","ignore"]});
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
  for (const artifact of ["Regexile Companion.exe","WebView2Loader.dll","ui/index.html","ui/app.js","ui/app.css",
    "THIRD-PARTY-NOTICES.txt","GAME-ASSET-SOURCES.md","engine/LICENSE.md","WebView2-LICENSE.txt",
    "ui/fonts/dignitary-grandeur-LICENSE.txt"])
    assert.ok(existsSync(join(folder,artifact)), "Missing packaged file: "+artifact);
  const notices=readFileSync(join(folder,"THIRD-PARTY-NOTICES.txt"),"utf8");
  for(const name of ["react","saxes","@base-ui/react","@modelcontextprotocol/server"])
    assert.ok(notices.includes(`### ${name}@`), "Missing bundled license: "+name);
  const localPaths=[process.cwd(),process.cwd().replaceAll("\\","/")];
  for(const binary of ["Regexile Companion.exe","mcp.cjs","bridge.cjs","ui/app.js"]) {
    const data=readFileSync(join(folder,binary));
    for(const path of localPaths) for(const encoding of ["utf8","utf16le"])
      assert.ok(!data.includes(Buffer.from(path,encoding)),"Build contains the local checkout path: "+binary);
  }
  const created=request({action:"characterCreate",label:"Deadeye Sintética"});
  assert.equal(created.accessEnabled,false);
  assert.ok(created.activeId);
  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[join(folder,"mcp.cjs")],cwd:process.cwd(),env:local,
  }));
  assert.deepEqual((await client.listTools()).tools.map(tool=>tool.name),[
    "get_current_character","analyze_current_build","simulate_gear_swap","publish_build_recommendations",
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
  assert.equal(analysis.version,"0.26.0");
  assert.equal(analysis.skill,"Ice Shot");
  assert.ok(Number.isFinite(analysis.metrics?.Life),analysis.metricsError);
  const context={profileId:created.activeId,importedAt:analysis.importedAt,skillKey:analysis.skillKey};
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
  request({action:"characterClearFocus",profileId:created.activeId});
  assert.equal((await publish()).isError,true);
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
  console.log("Windows package, build focus, PoB2 refresh and passive simulation, packaged geometry, MCP and profile deletion.");
} finally {
  await client.close();
  rmSync(scratch,{recursive:true,force:true});
}
