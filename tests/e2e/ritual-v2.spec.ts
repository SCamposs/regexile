import { chooseOption } from "./select-field";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { getRegexEntry } from "../../src/content/regex";
import { canonical } from "../../src/domain/regex";

const url = "/farms/current/ritual";
const reroll = "Rarity: Rare\nRitual Tablet\nRitual Altars in Map allow rerolling Favours 3 additional times\nDeferring Favours at Ritual Altars in Map costs 30% reduced Tribute";
const omen = "Rarity: Rare\nRitual Tablet\nRitual Favours in Map have 65% increased chance to be Omens\nDeferring Favours at Ritual Altars in Map costs 30% reduced Tribute";
const alternative = omen.replace("Deferring", "Rerolling");
const freedom = "Rarity: Unique\nFreedom of Faith\nRitual Tablet\nCan Reroll Favours at Ritual Altars in your Maps twice as many times\nFavours at Ritual Altars in Area costs 10% increased Tribute";

test("Both standard routes restart Boss first per Head and leave corruption optional", async ({page}) => {
  await page.goto(url);
  for (const name of [/Tribute Economy/, /Reroll Engine/]) {
    await page.getByRole("tab", {name}).click();
    const ways = page.getByRole("region", {name:"Prepare the Waystones"});
    await expect(ways.getByText("Corruption · Optional")).toBeVisible();
    await expect(ways.getByText("Six explicit modifiers · Required")).toBeVisible();
    await expect(ways.getByText("Tier 15 · 30%+ Pack Size · Recommended", {exact:true})).toBeVisible();
    await expect(page.getByText(/Prioritize Partial Translations/)).toBeVisible();
    await expect(page.locator(".farm-master-group").filter({hasText:"Optional"}).getByRole("button",{name:/Unexpected Missions/})).toBeVisible();
    const cycle = page.getByRole("list", {name:"Altar order per Head with Ongoing Chants"});
    await expect(cycle.getByRole("listitem")).toHaveText([/Map 1Boss first/, /Map 2Boss first/, /Map 3Situational/, /Maps 4–6Fast route/]);
    await expect(page.getByText(/maps 7–10 are maps 1–4/)).toBeVisible();
    const details=page.getByRole("button",{name:"When to take the faster route"});
    await details.focus();
    await details.press("Enter");
    await expect(page.getByText(/11,500–12,000 Tribute/)).toBeVisible();
    await page.getByRole("button",{name:"Example Rite and Proliferations"}).click();
    await expect(page.getByRole("list",{name:"Example Rite maps"})).toBeVisible();
  }
});

test("Both Ritual variants explain completion and the shared belt priority", async ({ page }) => {
  await page.goto(url);
  for (const variant of [/Tribute Economy/, /Reroll Engine/]) {
    await page.getByRole("tab", { name: variant }).click();
    const section = page.getByRole("region", { name: "Ritual Atlas priorities", exact: true });
    await expect(section.getByText(/complete the entire Ritual tree.*Headhunter and Mageblood/)).toBeVisible();
    await expect(section.getByRole("radio", { name: "Farm priorities" })).toBeChecked();
    await section.getByRole("button", { name: /Which passives matter most|Why these passives/ }).click();
    await expect(section.getByText(/50% chance to be a belt, charm or flask/)).toBeVisible();
  }
});

test("Ritual Atlas shows connected routes and lets players inspect nodes with mouse, keyboard and touch", async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(url);
  await page.getByRole("tab", { name: /Reroll Engine/ }).click();
  const tree = page.getByRole("region", { name: "Ritual Atlas tree", exact: true });
  const graph = tree.getByRole("group", { name: "Atlas nodes" });
  await expect(graph.getByRole("button")).toHaveCount(37);
  await tree.getByRole("radio", { name: "Deferral first" }).click();
  await expect(tree.getByRole("status")).toHaveText("4 highlighted");
  await tree.getByRole("radio", { name: "Farm priorities" }).click();
  await expect(tree.getByRole("status")).toHaveText("30 highlighted");

  const queen = graph.getByRole("button", { name: "Mysterious Rites" });
  await expect(queen).toHaveAccessibleDescription(/ten extra Omens.*Defeat The Bodach/);
  await queen.hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toContainText("ten extra Omens");
  await expect(tooltip).toContainText("Defeat The Bodach");
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();

  const start = graph.getByRole("button", { name: "Ritual start" });
  await start.focus();
  await expect(tooltip).toContainText("The root is free");
  await start.press("ArrowUp");
  const focused = page.locator(":focus");
  await expect(focused).toHaveAccessibleName("Increased Tribute");
  await expect(tooltip).toContainText("5% increased Tribute");
  await focused.press("Home");
  await expect(start).toBeFocused();

  const choice = graph.getByRole("button", { name: "Traveller’s Woe" });
  await choice.click();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(tree.getByText("Farm choice")).toContainText("Tainted");
  await tree.getByRole("radio", { name: "Deferral first" }).click();
  await expect(tree.getByRole("status")).toHaveText("4 highlighted");
  await expect(choice).toHaveAttribute("data-status", "other");
  const patient = graph.getByRole("button", { name: "Patient Devotion" });
  await expect(patient).toHaveAttribute("data-status", "recommended");
  await patient.click();
  await tree.getByRole("radio", { name: "Farm priorities" }).click();
  await tree.screenshot({ path: ".local/evidence/ritual-v2/atlas-desktop.png", animations: "disabled" });

  const touch = await browser.newPage({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });
  try {
    await touch.goto(new URL(url, baseURL).href);
    const mobileTree = touch.getByRole("region", { name: "Ritual Atlas tree", exact: true });
    await mobileTree.getByRole("button", { name: "Royal Lenience" }).tap();
    await expect(mobileTree.getByRole("heading", { name: "Royal Lenience", exact: true })).toBeVisible();
    await expect(mobileTree.getByRole("paragraph").filter({ hasText: "500% more Offered Tribute" })).toBeVisible();
    await expect.poll(() => touch.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await mobileTree.screenshot({ path: ".local/evidence/ritual-v2/atlas-mobile.png", animations: "disabled" });
  } finally {
    await touch.close();
  }
});

test("Ritual v2 compares setups, models deferral and changes the Rite sequence", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => document.documentElement.setAttribute("data-test-copy", value) },
    });
  });
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Head of the King Omen Farm", level: 1 })).toBeVisible();
  const loadout = page.getByRole("list", { name: "Tablet loadout" });
  const tribute = page.getByRole("tab", { name: /Tribute Economy/ });
  await expect(tribute).toHaveAttribute("aria-selected", "true");
  await expect(loadout.getByRole("heading", { name: "Tribute Engine" })).toBeVisible();
  await expect(page.getByText("50%+ combined deferral reduction", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Unexpected Missions/ })).toBeVisible();
  await tribute.focus();
  await tribute.press("ArrowRight");
  const rerollTab = page.getByRole("tab", { name: /Reroll Engine/ });
  await expect(rerollTab).toBeFocused();
  await rerollTab.press("Enter");
  await expect(loadout.getByRole("heading", { name: "Reroll Engine" })).toBeVisible();
  const meter = page.getByRole("meter");
  await expect(loadout.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) })).toHaveCount(3);
  await expect(meter).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("tab", { name: /Citadel/ }).click();
  await expect(loadout.getByRole("heading", { name: "Additional Omen Engine" })).toBeVisible();
  await chooseOption(page.getByLabel("Additional Omen Engine deferral"), "0");
  await expect(meter).toHaveAttribute("aria-valuenow", "91.8");
  const partial = page.getByRole("slider", { name: "Partial Translations" });
  await partial.focus();
  await partial.press("ArrowRight");
  await expect(partial).toHaveAttribute("aria-valuetext", "1%");
  await partial.press("ArrowLeft");
  await expect(meter).toHaveAttribute("aria-valuenow", "91.8");
  await page.getByRole("button", { name: "Compare with the altar" }).click();
  const unmodifiedFee = page.getByRole("textbox", { name: "Unmodified deferral fee (if known)", exact: true });
  const observedFee = page.getByRole("textbox", { name: "Observed deferral fee", exact: true });
  await unmodifiedFee.fill("100");
  await observedFee.fill("10");
  await expect(page.getByText(/Observed minus estimate · \+2 Tribute/)).toBeVisible();
  await page.getByRole("button", { name: "Increase Observed deferral fee", exact: true }).click();
  await expect(observedFee).toHaveValue("11");
  await observedFee.press("ArrowDown");
  await expect(observedFee).toHaveValue("10");
  await observedFee.fill("0");
  await observedFee.press("ArrowDown");
  await expect(observedFee).toHaveValue("0");
  await observedFee.clear();
  await expect(page.getByText(/Observed minus estimate/)).toHaveCount(0);
  const route = page.getByRole("list", { name: "Example Rite maps" });
  await expect(route.getByRole("listitem")).toHaveCount(5);
  await page.getByRole("checkbox", { name: "Ongoing Chants" }).check();
  await expect(route.getByRole("listitem")).toHaveCount(6);
  await expect(route.getByText("Carries 4 prior bonuses")).toBeVisible();
  const jado = page.getByRole("button", { name: /T1 · Trove Seekers/ });
  await jado.hover();
  expect(await jado.evaluate(el => Number.parseFloat(getComputedStyle(el).paddingInlineStart))).toBeGreaterThanOrEqual(8);
  await expect(page.getByRole("heading", { name: "Copy Waystone filters", exact: true })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([]);
  await page.getByRole("button", { name: "Compare with the altar" }).click();
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  await page.screenshot({ path: ".local/evidence/ritual-v2/guide-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(url);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("tab", { name: /Citadel/ }).click();
  await expect(loadout.getByRole("heading", { name: "Additional Omen Engine" })).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  await page.screenshot({ path: ".local/evidence/ritual-v2/guide-mobile.png", fullPage: true });
  await page.getByRole("link", { name: "View the PoE2 0.5.5 guide in the archive" }).click();
  await expect(page).toHaveURL(/\/farms\/archive\/0\.5\.5\/ritual$/);
  await expect(page.getByRole("group", { name: "Farm flow" })).toBeVisible();
});

test("Ritual crafting copies exact searches and keeps popovers usable with keyboard and touch", async ({ page, browser, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => document.documentElement.setAttribute("data-test-copy", value) },
    });
  });
  await page.goto(url);
  await page.getByRole("tab", { name: /Reroll Engine/ }).click();
  const waystone = page.getByRole("region", { name: "Prepare the Waystones" });
  const waystoneRegex = waystone.getByRole("button", { name: /Pack Size.*Recommended regex/ });
  await waystoneRegex.click();
  const waystonePopup = page.getByRole("dialog", { name: /Pack Size.*Recommended/ });
  for (const [name, id] of [
    ["Pack Size 30%+", "maps-ritual-pack-size-30"],
    ["Both rolls at 25%+", "maps-ritual-pack-size-monster-rarity-25"],
    ["Either modifier", "maps-ritual-density-shortlist"],
  ]) {
    const value = canonical(getRegexEntry(id)!);
    await expect(waystonePopup.locator("code").filter({ hasText: value })).toBeVisible();
    await waystonePopup.getByRole("button", { name: `Copy ${name}`, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copy", value);
  }
  await page.keyboard.press("Escape");
  await expect(waystoneRegex).toBeFocused();
  const cases = [
    ["Reroll Engine", String.raw`"favours \d+ add" "deferring favours"`],
    ["Omen Engine", '"be omens" "deferring favours"'],
    ["Freedom of Faith", '"freedom of faith"'],
    ["Bulk Crafting", String.raw`"favours \d+ add|deferring favours|be omens"`],
  ] as const;
  const crafting = page.getByRole("button", { name: "Bulk Tablet Crafting", exact: true });
  await expect(crafting).toHaveAttribute("aria-expanded", "false");
  for (const [title, value] of cases) {
    if (title === "Bulk Crafting") await crafting.click();
    const trigger = page.getByRole("button", { name: `${title} regex`, exact: true });
    if (title === "Reroll Engine") {
      await trigger.focus();
      await trigger.press("Enter");
    } else await trigger.click();
    const popup = page.getByRole("dialog", { name: title, exact: true });
    await expect(popup.locator("code")).toHaveText(value);
    const copy = popup.getByRole("button", { name: "Copy regex", exact: true });
    if (title === "Reroll Engine") {
      await expect(copy).toBeFocused();
      await copy.press("Enter");
    } else await copy.click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copy", value);
    expect(await page.locator("html").getAttribute("data-test-copy")).not.toContain(String.raw`\|`);
    await expect(copy).toHaveAttribute("data-state", "copied");
    const openedAxe = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(openedAxe.violations.map(v => v.id)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(popup).toBeHidden();
    await expect(trigger).toBeFocused();
  }
  await expect(page.getByRole("heading", { name: "Reforge the leftovers" })).toBeVisible();
  await page.locator('[id="ritual-crafting-triage"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: ".local/evidence/ritual-crafting/desktop.png", animations: "disabled" });
  if (!baseURL) throw new Error("Missing test base URL");
  const touch = await browser.newPage({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true });
  try {
    await touch.goto(new URL(url, baseURL).href);
    await touch.getByRole("tab", { name: /Reroll Engine/ }).tap();
    await touch.getByRole("button", { name: /Pack Size.*Recommended regex/ }).tap();
    const waystoneBox = await touch.getByRole("dialog", { name: /Pack Size.*Recommended/ }).boundingBox();
    expect(waystoneBox).not.toBeNull();
    expect(waystoneBox!.x).toBeGreaterThanOrEqual(0);
    expect(waystoneBox!.x + waystoneBox!.width).toBeLessThanOrEqual(320);
    await touch.keyboard.press("Escape");
    await touch.getByRole("button", { name: "Bulk Tablet Crafting", exact: true }).tap();
    await touch.getByRole("button", { name: "Bulk Crafting regex", exact: true }).tap();
    const popup = touch.getByRole("dialog", { name: "Bulk Crafting", exact: true });
    const box = await popup.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    await expect.poll(() => touch.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await touch.screenshot({ path: ".local/evidence/ritual-crafting/mobile.png", animations: "disabled" });
  } finally {
    await touch.close();
  }
});

test("Ritual v2 planner keeps each variant's pastes and saves the selected setup", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: "Plan a session" }).click();
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_TEST_KEY!);
  await page.getByRole("button", { name: "Unlock workspace" }).click();
  const session = page.getByRole("group", { name: "Farm session", exact: true });
  await session.getByRole("button", { name: "New session" }).click();
  await session.getByLabel("Session name").fill("Ritual v2 City coverage");
  await expect(session.getByRole("radio", { name: /Tribute Economy/ })).toBeChecked();
  await session.getByRole("radio", { name: /Reroll Engine/ }).check();
  await session.getByRole("textbox", { name: "Waystone", exact: true }).fill("Waystone (Tier 15)");
  await chooseOption(session.getByRole("combobox", { name: "Active Tablet slots" }), "3");
  await session.getByRole("textbox", { name: "Tablet 1 · Reroll Engine" }).fill(reroll);
  await session.getByRole("textbox", { name: "Tablet 2 · Omen Engine" }).fill(omen);
  await session.getByRole("textbox", { name: "Tablet 3 · Freedom of Faith" }).fill(freedom);
  await expect(session.getByText("Item requirements met", { exact: true })).toBeVisible();
  await session.getByRole("radio", { name: /Citadel/ }).check();
  await expect(session.getByText("Item requirements unmet", { exact: true })).toBeVisible();
  await chooseOption(session.getByRole("combobox", { name: "Active Tablet slots" }), "4");
  const third = session.getByRole("textbox", { name: "Tablet 3 · Additional Omen Engine" });
  await third.fill(alternative);
  await expect(session.getByRole("textbox", { name: "Tablet 4 · Freedom of Faith" })).toHaveValue(freedom);
  await expect(session.getByText("Item requirements met", { exact: true })).toBeVisible();
  await expect(session.getByText(/two deferral rolls at the altar/)).toBeVisible();
  await session.getByRole("radio", { name: /Reroll Engine/ }).check();
  await expect(session.getByRole("textbox", { name: "Tablet 3 · Freedom of Faith" })).toHaveValue(freedom);
  await session.getByRole("radio", { name: /Citadel/ }).check();
  await expect(third).toHaveValue(alternative);
  await session.getByRole("button", { name: "Save session", exact: true }).click();
  await expect(session.getByText("Session saved.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Plan a session" }).click();
  await expect(third).toHaveValue(alternative);
  await expect(session.getByRole("radio", { name: /Citadel/ })).toBeChecked();
});


test("Tribute Economy copies the exact bulk filter and preserves the City section deep link", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => document.documentElement.setAttribute("data-test-copy", value) },
    });
  });
  await page.goto(url);
  await expect(page.getByRole("tab", { name: /Tribute Economy/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Bulk Tablet Crafting", exact: true }).click();
  const cases = [
    ["Tribute Engine", '"rerolling favours.*reduced tribute" "deferring favours"'],
    ["Bulk Crafting", '"rerolling favours.*reduced tribute|deferring favours|be omens"'],
  ] as const;
  for (const [title, value] of cases) {
    await page.getByRole("button", { name: title + " regex", exact: true }).click();
    const popup = page.getByRole("dialog", { name: title, exact: true });
    await expect(popup.locator("code")).toHaveText(value);
    await popup.getByRole("button", { name: "Copy regex", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-test-copy", value);
    await page.keyboard.press("Escape");
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([]);
  await page.goto(url + "#farm-section-2");
  await expect(page.getByRole("tab", { name: /Citadel/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Cities and Citadels" })).toBeVisible();
  await page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "Prepare the Waystones" }).click();
  await expect(page.getByRole("tab", { name: /Citadel/ })).toHaveAttribute("aria-selected", "true");
});
