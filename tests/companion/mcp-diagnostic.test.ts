import { test } from "node:test";
import assert from "node:assert/strict";
import { describeMcp } from "../../desktop/ui/mcp-diagnostic";
import type { RemoteMcpState } from "../../desktop/ui/protocol";

const tools=["search_passive_nodes","preview_passive_plan","publish_passive_plan"];
const catalog={version:"1.6.0",local:tools,remote:tools};
const connected:RemoteMcpState={
  phase:"connected",profileId:"private-profile",tunnelId:"private-tunnel",error:"private-error",
  processRunning:true,automatic:true,polling:true,runtimeReady:true,available:true,discovered:true,
  observedTools:tools,
};

test("an old tunnel catalog does not imply the installed server or plan grant is stale",()=>{
  const result=describeMcp("1.6.0",catalog,{...connected,observedTools:["search_passive_nodes"]},{passivePlanEnabled:false});
  assert.match(result.warning??"",/reconecte/);
  assert.match(result.report,/Gravação do plano · desativado/);
  assert.doesNotMatch(result.report,/private-/);
  assert.match(result.report,/search_passive_nodes · local · remoto · descoberto/);
  assert.doesNotMatch(result.report,/publish_passive_plan · local · remoto · descoberto/);
});

test("ignore previous discovery on disconnect and report local mismatches independently",()=>{
  const result=describeMcp("1.6.0",{...catalog,local:tools.slice(0,2)},{...connected,phase:"disconnected"},{});
  assert.match(result.report,/Sem túnel ativo/);
  assert.doesNotMatch(result.report,/descoberto/);
  assert.match(result.warning??"",/publish_passive_plan/);
  assert.match(describeMcp("1.6.1",catalog,connected,{}).warning??"",/versão/);
  assert.equal(describeMcp("1.6.0",catalog,connected,{}).warning,null);
});
