import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const folder = resolve("build/companion-v2");
const scratch = mkdtempSync(join(tmpdir(), "regexile-companion-v2-"));
const local = { LOCALAPPDATA: scratch };
const env = {...process.env,...local,NODE_OPTIONS:""};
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
try {
  for (const artifact of ["Regexile Companion.exe","WebView2Loader.dll","ui/index.html","ui/app.js","ui/app.css"])
    assert.ok(existsSync(join(folder,artifact)), "Missing packaged file: "+artifact);
  const fixture = spawnSync(join(folder,"Regexile Companion.exe"),["--check"],hidden);
  assert.equal(fixture.status,0,fixture.error?.message || fixture.stderr || "OCR synthetic image check failed");
  const lines = fixture.stdout.trim().split(/\r?\n/).filter(line=>line.trim());
  assert.ok(lines.length>=3,"Fixture must yield recognized lines");

  const created=request({action:"characterCreate",label:"Deadeye Sintética"});
  assert.equal(created.accessEnabled,false);
  assert.ok(created.activeId);
  const pending=request({action:"characterCapture",lines});
  assert.ok(pending.pendingCapture,"An unnamed panel must require profile association");
  assert.equal(pending.active.lastCaptureAt,null);
  assert.equal("lines" in pending.pendingCapture,false);
  const observed=request({action:"characterCapture",lines,profileId:created.activeId});
  assert.equal(observed.active.observations.life.value,669);
  assert.equal(observed.active.observations.fireResistance.value,-33);
  assert.ok(observed.active.observations.fireResistance.capturedAt);
  assert.equal(observed.active.observations.fireResistance.source,"panel");

  await client.connect(new StdioClientTransport({
    command:process.execPath,args:[join(folder,"mcp.cjs")],cwd:process.cwd(),env:local,
  }));
  assert.deepEqual((await client.listTools()).tools.map(tool=>tool.name),["get_current_character"]);
  const read=async()=> (await client.callTool({name:"get_current_character",arguments:{}})).structuredContent;
  assert.equal((await read()).access,"disabled");
  request({action:"characterAccess",enabled:true});
  assert.equal((await read()).character.observations.life.value,669);
  const code=deflateSync(readFileSync("tests/pob/ice-shot.xml")).toString("base64url");
  request({action:"characterImport",profileId:created.activeId,text:code});
  const imported=(await read()).character;
  assert.match(imported.reference.sheet,/Deadeye/i);
  assert.equal(imported.observations.life.value,669);
  assert.equal(bridgeReply({action:"characterImport",profileId:created.activeId,text:"código incompleto"}).ok,false);
  assert.deepEqual((await read()).character.reference,imported.reference);
  request({action:"characterCapture",profileId:created.activeId,lines:["Character","Life 706"]});
  assert.equal((await read()).character.observations.life.value,706);
  assert.equal((await read()).character.observations.fireResistance.value,-33);
  request({action:"characterAccess",enabled:false});
  assert.deepEqual(await read(),{game:"PoE2",access:"disabled",character:null});
  console.log("Windows OCR fixture → bundled bridge → persistent character → bundled MCP → revocation.");
} finally {
  await client.close();
  rmSync(scratch,{recursive:true,force:true});
}
