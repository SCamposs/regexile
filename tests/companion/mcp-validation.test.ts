import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { characterOutputSchema } from "../../src/companion/character-state";
import { passivePlanInput } from "../../src/companion/passive-plan";
import { recommendationContent } from "../../src/companion/recommendations";

test("Unicode input checks still run after moving them out of discovery",()=>{
  const reason=(text:string)=>passivePlanInput.safeParse({
    revision:randomUUID(),strategy:"independent",pointBudget:2,priorities:[{nodeId:10,reason:text}],
  }).success;
  const summary=(text:string)=>recommendationContent.safeParse({summary:text,passives:[],gear:[]}).success;
  for(const check of [reason,summary]) {
    assert.ok(check("Defesa e recuperação · 火"));
    for(const invalid of [" ","a\u0000b","a\nb","a\u200bb","a\u202eb","a\u{e0001}b"])
      assert.equal(check(invalid),false);
  }
  assert.equal(reason("a".repeat(241)),false);
});

test("MCP character output preserves names, planner ID case and ordered pairs",()=>{
  const valid=(label:string,levels:number[])=>characterOutputSchema.safeParse({
    game:"PoE2",access:"granted",character:{label,reference:null,candidates:[],session:[],
      focus:{source:"planner",label:"Teste",ascendancy:null,targetLevel:null,equipment:[],skills:[],
        passives:[{id:"Fire_2",level_interval:levels}]}},
  }).success;
  assert.ok(valid("Érica 火_2",[0,100]));
  for(const name of ["-abc","a\u200bb","a/b","a".repeat(49)]) assert.equal(valid(name,[1,2]),false);
  for(const range of [[2,1],[1],[1,2,3],[-1,3],[1,101]]) assert.equal(valid("Teste",range),false);
});
