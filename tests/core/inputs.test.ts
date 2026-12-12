import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { compareItems, itemFacts } from "../../src/domain/items";
import { checkSecrets } from "../../src/domain/pob/xml";
import { equippedItems, parsePob } from "../../src/domain/pob";
import { publicAddress, readCode, shareId } from "../../src/server/share";

test("only bare public pobb.in IDs are accepted, never redirects or special addresses",async()=>{
  assert.equal(shareId("https://pobb.in/abc123_x-Z"),"abc123_x-Z");
  for (const value of ["http://pobb.in/abcdefgh","https://pobb.in:443/abcdefgh","https://pobb.in/abc/../def",
    "https://pobb.in@127.0.0.1/abcdefgh","https://pobb.in/abcdefgh?next=localhost","https://pobb.in/ab%2Fcd1234",
    "https://pobb.in./abcdefgh","https://pobb.in/abcdefgh#id","https://pobb.in.evil/abcdefgh"]) {
    assert.throws(()=>shareId(value),/Only https/);
  }
  assert.equal(publicAddress("1.1.1.1"),true);
  for(const ip of ["::1","::ffff:1.2.3.4","0.0.0.0","127.0.0.2","169.254.169.254","172.16.1.2",
    "10.128.1.1","100.100.100.200","192.168.1.2","224.0.0.1","192.0.2.123","198.18.0.1","203.0.113.1"])
    assert.equal(publicAddress(ip),false);
  async function* body(){yield Buffer.from("a"); yield Buffer.alloc(1048576);}
  await assert.rejects(readCode(302,"text/plain",body()));
  await assert.rejects(readCode(200,"text/html",body()));
  await assert.rejects(readCode(200,"text/plain",body()));
});

test("reject pasted config and escaped JSON credential keys before storage",()=>{
  for(const name of ["REGEXILE_MCP_TOKEN","REGEXILE_DB_AUTH_TOKEN","REGEXILE_USERS","access_token","refresh_token","client_secret","apiKey"]){
    for(const text of [name+"=",JSON.stringify({[name]:""})]){
      assert.throws(()=>checkSecrets(text),/credentials/);
      assert.throws(()=>checkSecrets(JSON.stringify({notes:text})),/credentials/);
    }
  }
});

test("two swaps remove the originals, reject Tablets and preserve uncertainty",async()=>{
  const gear=equippedItems(parsePob(await readFile("tests/pob/ice-shot.xml","utf8")));
  const items=[
    {id:"a",raw:"Item Class: Helmets\nRarity: Rare\nTest Hat\nShabby Hood\n--------\nItem Level: 43\n--------\n+49 to maximum Life\n+8% to Fire Resistance"},
    {id:"b",raw:"Item Class: Boots\nRarity: Rare\nTest Trail\nRawhide Boots\n--------\nItem Level: 44\n--------\n+45 to maximum Life\n+29% to Cold Resistance"},
  ].map(i=>({...i,updatedAt:"",price:{amount:10,unit:"Exalted Orb"}}));
  const check=()=>compareItems(gear,items,{swaps:[{slot:"Helmet",itemId:"a"},{slot:"Boots",itemId:"b"}],
    constraints:[{stat:"Fire Resistance",current:80,minimum:75,required:true},{stat:"Spirit",minimum:20,required:false}],
    budget:{unit:"Exalted Orb",amount:19}});
  const result=check();
  // The two equipped items explicitly grant +35 and +24. The engine separately applies multipliers.
  assert.deepEqual(result.deltas.find(d=>d.stat==="Maximum Life"),{stat:"Maximum Life",removed:59,added:94,delta:35});
  assert.deepEqual(result.checks.map(c=>c.status),["unmet","unknown"]);
  assert.equal(result.withinBudget,false);
  items[0].raw+="\n+12 to Spirit while moving";
  assert.equal(check().checks[0].projected,null);
  items[0].raw="Rarity: Rare\nTest\nUnknown Helm";
  assert.equal(check().changes[0].recognized,false);
  items[0].raw=items[1].raw;
  assert.throws(check,/class/);
  items[0].raw="Item Class: Tablets\nRarity: Rare\nTest\nBreach Precursor Tablet";
  assert.throws(check,/Tablets/);
  const fact=itemFacts("Rarity: Rare\nHat\nShabby Hood\n--------\nRequirements:\nLevel: 25\nDex: 23\n--------\nItem Level: 44");
  assert.deepEqual([fact.itemLevel,fact.requiredLevel,fact.attributes.Dexterity,fact.quality],[44,25,23,null]);
});
