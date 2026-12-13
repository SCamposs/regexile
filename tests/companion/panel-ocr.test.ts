import assert from "node:assert/strict";
import test from "node:test";
import { parsePanel } from "../../src/companion/panel-ocr";

test("recognized panel records exact observed values and ignores unlabeled numbers and unrelated text", ()=>{
  const parsed = parsePanel([
    "Character", "Character Name: QA_One",
    "Level 44 Deadeye", "Strength : 36", "Dexterity 91", "Intelligence 24",
    "Life 300 / 669", "Mana: 217", "Maximum Energy Shield 31", "Spirit 60", "Armour 28%", "Evasion Rating 1,110",
    "Resistances", "Fire −33%", "Cold 75% (139%)", "Lightning +25%", "Chaos -6%",
    "Uncapped Cold Resistance 137%", "Maximum Cold Resistance 78%",
    "Block Chance 5.2%", "99", "secret screenshot text",
  ]);
  assert.equal(parsed.recognized,true);
  assert.equal(parsed.name,"QA_One");
  assert.deepEqual(parsed.fields,{
    level:{value:44,unit:"points"},ascendancy:{value:"Deadeye"},
    strength:{value:36,unit:"points"},dexterity:{value:91,unit:"points"},intelligence:{value:24,unit:"points"},
    life:{value:300,unit:"points"},maximumLife:{value:669,unit:"points"},mana:{value:217,unit:"points"},
    maximumEnergyShield:{value:31,unit:"points"},spirit:{value:60,unit:"points"},
    armourPercent:{value:28,unit:"percent"},evasionRating:{value:1110,unit:"points"},
    fireResistance:{value:-33,unit:"percent"},coldResistance:{value:75,unit:"percent"},lightningResistance:{value:25,unit:"percent"},
    chaosResistance:{value:-6,unit:"percent"},uncappedColdResistance:{value:137,unit:"percent"},
    maximumColdResistance:{value:78,unit:"percent"},blockChance:{value:5.2,unit:"percent"},
  });
});

test("separate adjacent values and localized explicit labels work with an anchored pane", ()=>{
  const parsed=parsePanel(["Ficha do personagem","Nível","23","Força 22","Espírito 10",
    "Vida Máxima: 1.300", "Resistências","Fogo -28%", "Raio 7,2%"]);
  assert.deepEqual(parsed.fields,{
    level:{value:23,unit:"points"},strength:{value:22,unit:"points"},spirit:{value:10,unit:"points"},
    maximumLife:{value:1300,unit:"points"},fireResistance:{value:-28,unit:"percent"},lightningResistance:{value:7.2,unit:"percent"},
  });
});

test("unanchored tooltip, input lines, truncated values and conflicting rows never fill guesses", ()=>{
  const unanchored=parsePanel(["Level 44","Life 486","Mana 99","+19% to Fire Resistance"]);
  assert.equal(unanchored.recognized,false);
  assert.deepEqual(unanchored.fields,{});
  const conflict=parsePanel(["Character", "Level 1000", "Life 88", "Life 99", "Fire Resistance -2O%",
    "Resistances","cold unknown","this is not a panel row","Fire 33%", "Mana 12/7", "Spirit 86"]);
  assert.deepEqual(conflict.fields,{spirit:{value:86,unit:"points"}});
  assert.deepEqual(conflict.conflicts,["life"]);
  const identity=parsePanel(["Character","Character Name: QA_One","Character Name: QA_Two","Life 416"]);
  assert.equal(identity.identityAmbiguous,true);
  assert.equal(identity.name,null);
});
