import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegexEntry, tabletSections } from "../../src/content/regex";
import { canonical, compose, matchSearch } from "../../src/domain/regex";

// Exercise the actual Copy string and the independent per-clause workbench report.
function check(id: string, text: string, expected: boolean) {
  const entry = getRegexEntry(id)!;
  const pattern = canonical(entry);
  const result = compose({ entryIds: [id] }, text);
  const context = id + "\n" + text;
  assert.deepEqual(result.searches, [pattern], context);
  assert.equal(matchSearch(pattern, text), expected, context);
  assert.equal(result.matches, expected, context);
}

test("Ritual's shipped Waystones distinguish the shortlist, 25/25 and 30% searches", () => {
  for (const pack of [undefined, 24, 25, 26, 29, 30, 31, 100]) {
    for (const monster of [undefined, 24, 25, 26, 100]) {
      const lines = ["Item Class: Waystones", "Rarity: Rare", "Waystone (Tier 15)", "Item Rarity: +100%"];
      if (pack !== undefined) lines.push("Pack Size: +" + pack + "%");
      if (monster !== undefined) lines.push("Monster Rarity: +" + monster + "%");
      const text = lines.join("\r\n");
      check("maps-ritual-density-shortlist", text, pack !== undefined || monster !== undefined);
      check("maps-ritual-pack-size-monster-rarity-25", text, (pack ?? 0) >= 25 && (monster ?? 0) >= 25);
      check("maps-ritual-pack-size-30", text, (pack ?? 0) >= 30);
    }
  }
});

test("Abyss Rares needs tier 15–16 plus both 40% rarities independently", () => {
  for (const tier of [undefined, 14, 15, 16, 17]) {
    for (const item of [undefined, 39, 40, 41, 100]) {
      for (const monster of [undefined, 39, 40, 41, 100]) {
        for (const header of ["Waystone (Tier " + tier + ")", "Waystone Tier: " + tier]) {
          const lines = ["Item Class: Waystones", "Rarity: Rare", "Pack Size: +100%"];
          if (tier !== undefined) lines.push(header);
          if (item !== undefined) lines.push("Item Rarity: +" + item + "%");
          if (monster !== undefined) lines.push("Monster Rarity: +" + monster + "%");
          const expected = (tier === 15 || tier === 16) && (item ?? 0) >= 40 && (monster ?? 0) >= 40;
          check("maps-abyss-rares-item-monster-rarity-40", lines.join("\r\n"), expected);
        }
      }
    }
  }
});

for (const section of tabletSections) {
  for (const entry of section.entries.filter(e => e.combinedPattern && e.verification !== "historical")) {
    test(entry.id + " requires both modifiers on a single Tablet", () => {
      assert.equal(entry.patterns.length, 2);
      const [first, second] = entry.patterns.map(p => p.sourceText!);
      const tablet = (...lines: string[]) =>
        ["Item Class: Tablets", "Rarity: Rare", "Precursor Tablet", "--------", ...lines].join("\r\n");
      check(entry.id, tablet(), false);
      check(entry.id, tablet(first), false);
      check(entry.id, tablet(second), false);
      check(entry.id, tablet(first, second), true);
      check(entry.id, tablet(second, first), true);
      assert.throws(() => compose({ entryIds: [entry.id] }, tablet(first) + "\r\n" + tablet(second)), /one item/);
    });
  }
}
