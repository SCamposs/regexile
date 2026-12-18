import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const url = "/farms/current/ritual";
const reroll = "Rarity: Rare\nRitual Tablet\nRitual Altars in Map allow rerolling Favours 3 additional times\nDeferring Favours at Ritual Altars in Map costs 30% reduced Tribute";
const omen = "Rarity: Rare\nRitual Tablet\nRitual Favours in Map have 65% increased chance to be Omens\nDeferring Favours at Ritual Altars in Map costs 30% reduced Tribute";
const alternative = omen.replace("Deferring", "Rerolling");
const freedom = "Rarity: Unique\nFreedom of Faith\nRitual Tablet\nCan Reroll Favours at Ritual Altars in your Maps twice as many times\nFavours at Ritual Altars in Area costs 10% increased Tribute";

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
  const meter = page.getByRole("meter");
  await expect(loadout.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) })).toHaveCount(3);
  await expect(meter).toHaveAttribute("value", "100");
  await page.getByRole("radio", { name: /City Maps/ }).check();
  await expect(loadout.getByRole("heading", { name: "Additional Omen Engine" })).toBeVisible();
  await page.getByLabel("Additional Omen Engine deferral").selectOption("0");
  await expect(meter).toHaveAttribute("value", "91.8");
  await page.getByRole("button", { name: "Compare with the altar" }).click();
  await page.getByLabel("Unmodified deferral fee").fill("100");
  await page.getByLabel("Observed deferral fee").fill("10");
  await expect(page.getByText(/Observed minus estimate · \+2 Tribute/)).toBeVisible();
  const route = page.getByRole("list", { name: "Example Rite maps" });
  await expect(route.getByRole("listitem")).toHaveCount(5);
  await page.getByRole("checkbox", { name: "Ongoing Chants" }).check();
  await expect(route.getByRole("listitem")).toHaveCount(6);
  await expect(route.getByText("Carries 4 prior bonuses")).toBeVisible();
  const filters = page.getByRole("button", { name: "Tablet roles", exact: true });
  await filters.click();
  const combination = page.locator("article.regex-entry").filter({ has: page.getByRole("heading", { name: "Omen Chance + Reduced Reroll Cost", exact: true }) });
  await combination.getByRole("button", { name: "Copy combined" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-test-copy", '"^ritual favours.*be omens$" "^rerolling favours.*reduced tribute$"');
  await filters.click();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([]);
  await page.getByRole("button", { name: "Compare with the altar" }).click();
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  await page.screenshot({ path: ".local/evidence/ritual-v2/guide-desktop.png", fullPage: true });

  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(url);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("radio", { name: /City Maps/ }).check();
  await expect(loadout.getByRole("heading", { name: "Additional Omen Engine" })).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
  await page.screenshot({ path: ".local/evidence/ritual-v2/guide-mobile.png", fullPage: true });
  await page.getByRole("link", { name: "View the PoE2 0.5.5 guide in the archive" }).click();
  await expect(page).toHaveURL(/\/farms\/archive\/0\.5\.5\/ritual$/);
  await expect(page.getByRole("group", { name: "Farm flow" })).toBeVisible();
});

test("Ritual v2 planner keeps each variant's pastes and saves the selected setup", async ({ page }) => {
  await page.goto(url);
  await page.getByRole("button", { name: "Plan a session" }).click();
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_TEST_KEY!);
  await page.getByRole("button", { name: "Unlock workspace" }).click();
  const session = page.getByRole("group", { name: "Farm session", exact: true });
  await session.getByRole("button", { name: "New session" }).click();
  await session.getByLabel("Session name").fill("Ritual v2 City coverage");
  await session.getByRole("textbox", { name: "Waystone", exact: true }).fill("Waystone (Tier 15)");
  await session.getByRole("combobox", { name: "Active Tablet slots" }).selectOption("3");
  await session.getByRole("textbox", { name: "Tablet 1 · Reroll Engine" }).fill(reroll);
  await session.getByRole("textbox", { name: "Tablet 2 · Omen Engine" }).fill(omen);
  await session.getByRole("textbox", { name: "Tablet 3 · Freedom of Faith" }).fill(freedom);
  await expect(session.getByText("Item requirements met", { exact: true })).toBeVisible();
  await session.getByRole("radio", { name: /City Maps/ }).check();
  await expect(session.getByText("Item requirements unmet", { exact: true })).toBeVisible();
  await session.getByRole("combobox", { name: "Active Tablet slots" }).selectOption("4");
  const third = session.getByRole("textbox", { name: "Tablet 3 · Additional Omen Engine" });
  await third.fill(alternative);
  await expect(session.getByRole("textbox", { name: "Tablet 4 · Freedom of Faith" })).toHaveValue(freedom);
  await expect(session.getByText("Item requirements met", { exact: true })).toBeVisible();
  await expect(session.getByText(/two deferral rolls at the altar/)).toBeVisible();
  await session.getByRole("radio", { name: /Standard Maps/ }).check();
  await expect(session.getByRole("textbox", { name: "Tablet 3 · Freedom of Faith" })).toHaveValue(freedom);
  await session.getByRole("radio", { name: /City Maps/ }).check();
  await expect(third).toHaveValue(alternative);
  await session.getByRole("button", { name: "Save session", exact: true }).click();
  await expect(session.getByText("Session saved.", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Plan a session" }).click();
  await expect(third).toHaveValue(alternative);
  await expect(session.getByRole("radio", { name: /City Maps/ })).toBeChecked();
});
