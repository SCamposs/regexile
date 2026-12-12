import {test} from "node:test";
import assert from "node:assert/strict";
import {compareItems,itemFacts} from "../../src/domain/items";

const hood="Rarity: Rare\nDaybreak\nShabby Hood\n--------\nItem Level: 44\n--------\n+17% to Fire Resistance";
const constraint=(stat:string)=>({stat,minimum:1,current:0,required:true});
function swap(slot:string,raw:string,before=hood) {
  return compareItems([{slot,itemId:"old",raw:before}],[{id:"new",raw,updatedAt:""}],{
    swaps:[{slot,itemId:"new"}],constraints:["Sockets","Maximum Energy Shield","Fire Resistance"].map(constraint)
  });
}

test("PoB2 base detection for magic and superior gear, mixed inline requirements and corrupted items",()=>{
  const item=itemFacts("Item Class: Helmets\r\nRarity: Magic\r\nRobust Shabby Hood of the Fox\r\n--------\r\nRequires: Level 15, 12 Str, 37 (unmet) Dex\r\nItem Level: 44\r\n--------\r\n+12% to Cold Resistance (rune)\r\nTwice Corrupted");
  assert.equal(item.name,"Robust Shabby Hood of the Fox");
  assert.equal(item.base,"Shabby Hood");
  assert.deepEqual([item.requiredLevel,item.itemLevel,item.attributes.Strength,item.attributes.Dexterity,item.attributes.Intelligence],[15,44,12,37,null]);
  assert.equal(item.corrupted,true);
  assert.equal(item.runes.length,1);
  assert.equal(item.unknown.length,0);
  const full=itemFacts(hood+"\nRequires: Level 55, 20 Strength, 10 Dexterity, 8 (unmet) Intelligence");
  assert.deepEqual(full.attributes,{Strength:20,Dexterity:10,Intelligence:8});
  assert.equal(full.unknown.length,0);
  assert.equal(itemFacts(hood+"\nRequires: Level 55, 20 Mystery").unknown.length,1);
  assert.equal(itemFacts("Rarity: Normal\nSuperior Shabby Hood").base,"Shabby Hood");
  assert.equal(itemFacts("Rarity: Rare\nUnknown\nNot A Shabby Hood").base,"Not A Shabby Hood");
});

test("slot eligibility includes all three weapon sets, distinct flasks and charms",()=>{
  const quiver="Rarity: Normal\nBlunt Quiver";
  const flask="Rarity: Normal\nGiant Life Flask";
  const bow="Rarity: Normal\nCrude Bow";
  for(const suffix of [""," Swap"," Set 3"]){
    assert.throws(()=>swap("Weapon 1"+suffix,quiver,bow),/slot/);
    assert.throws(()=>swap("Weapon 2"+suffix,bow,quiver),/slot/);
    assert.equal(swap("Weapon 1"+suffix,bow,bow).changes[0].recognized,true);
  }
  assert.equal(swap("Flask 1",flask,flask).changes[0].recognized,true);
  assert.throws(()=>swap("Flask 2",flask),/slot/);
  assert.throws(()=>swap("Charm 1",flask),/slot/);
  assert.throws(()=>swap("Flask 1","Rarity: Normal\nAmethyst Charm"),/slot/);
  assert.throws(()=>swap("Helmet","Item Class: Quivers\n"+hood),/class/);
});

test("pasted rows never combine items or assert sockets and local defence as character totals",()=>{
  assert.throws(()=>swap("Helmet",hood+"\n"+hood),/one item/);
  const result=swap("Helmet",hood+"\nSockets: S S\n+10 to maximum Energy Shield");
  assert.equal(result.checks[0].projected,null);
  assert.equal(result.deltas.some(d=>d.stat==="Sockets"),false);
  assert.equal(result.checks[1].projected,null);
  const both=swap("Helmet",hood+"\nSockets: S S",hood+"\nSockets: S");
  assert.equal(both.checks[0].projected,1);
  assert.equal(itemFacts(hood+"\nSockets: J J").totals.Sockets,undefined);
  assert.equal(itemFacts(hood+"\nSockets: X").totals.Sockets,undefined);
  assert.equal(itemFacts(hood+"\n+"+"9".repeat(400)+" to maximum Life").totals["Maximum Life"],undefined);
  assert.equal(swap("Helmet",hood+"\nUnidentified").checks[2].status,"unknown");
});
test("both final hands are checked together and conditional pairs stay partial",()=>{
  const gear=["Crude Claw","Aged Tower Shield"].map((base,i)=>({slot:"Weapon "+(i+1),itemId:"old"+i,raw:"Rarity: Normal\n"+base}));
  const compare=(...names:string[])=>{
    const items = names.map((base,i)=>({id:String(i),raw:"Rarity: Normal\n"+base,updatedAt:""}));
    return compareItems(gear,items,{swaps:items.map((item,i)=>({slot:gear[i].slot,itemId:item.id}))});
  };
  for(const base of ["Alloy Crossbow","Ashen Staff","Aegis Quarterstaff","Alpha Talisman","Crude Bow"])
    assert.throws(()=>compare(base),/conflict/);
  assert.throws(()=>compare("Crude Claw","Acrid Wand"),/conflict/);
  assert.throws(()=>compare("Acrid Wand","Crude Claw"),/conflict/);
  for(const [main,off] of [["Ashen Staff","Antler Focus"],["Crude Bow","Acrid Wand"],["Alpha Talisman","Aromatic Sceptre"]])
    assert.equal(compare(main,off).incomplete,true);
  assert.equal(compare("Crude Bow","Blunt Quiver").incomplete,false);
});
