import AxeBuilder from "@axe-core/playwright";
import { expect, test, devices } from "@playwright/test";

const sectionScreenshot = {
  animations: "disabled",
  style: ".workspace-header, .skip-link { visibility: hidden; }",
} as const;

test("trace runes, explore a term, and keep search anchors and history", async ({ page }) => {
  const evidence = ".local/evidence/expedition/";
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/maps");
  await page.getByRole("searchbox").fill("remnant order");
  const result = page.getByRole("region", { name: "Reference topics" }).getByRole("link");
  await expect(result).toHaveAttribute("href", "/reference/expedition#remnant-order");
  await result.click();
  await expect(page.locator("#remnant-order h2")).toBeInViewport();
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("remnant order");
  await page.goto("/reference/expedition");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTitle("GGG’s Expedition gameplay excerpt")).toHaveCount(0);
  const sources = page.getByRole("button", { name: "Sources", exact: true });
  const citations = page.locator("#sources ul");
  await expect(sources).toHaveAttribute("aria-expanded", "false");
  await expect(citations).toBeHidden();
  await sources.focus();
  await page.keyboard.press("Enter");
  await expect(sources).toHaveAttribute("aria-expanded", "true");
  await expect(citations.getByRole("link", { name: "Fubgun’s Grand Expedition strategy for 1.0" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(citations).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: evidence + "desktop-guide.png", fullPage: true, caret: "initial" });
  const section = page.locator("#remnant-order");
  const tiers = section.locator("ol").first();
  await expect(tiers.getByRole("listitem").filter({ hasText: /Tier SS/ }).first()).toContainText("Opulent");
  await expect(tiers).toContainText("Power");
  await expect(tiers).toContainText("Rebirth");
  await expect(section.getByRole("table")).toHaveCount(0);
  const route = section.getByRole("list", { name: "Remnants in blast order" });
  await expect.poll(() => route.locator("img").evaluateAll(images =>
    images.length === 3 && images.every(image => image instanceof HTMLImageElement && image.complete && image.naturalWidth === 64 && image.src.endsWith(".svg"))
  )).toBe(true);
  const steps = route.locator(":scope > li");
  await expect(steps.nth(1).getByRole("list")).toContainText("Opulent Rune");
  await expect(steps.nth(2).getByRole("list")).toContainText("Opulent Rune");
  await section.screenshot({ path: evidence + "desktop-sequence.png", ...sectionScreenshot });
  const swap = section.getByRole("button", { name: "Move Opulent to second" });
  await swap.focus();
  await page.keyboard.press("Enter");
  await expect(section.getByRole("status")).toHaveText("Opulent reaches 1 later Remnant.");
  await expect(steps.nth(1).getByRole("list")).toHaveText("Cold Rune");
  await expect(steps.nth(2).getByRole("list")).toContainText("Opulent Rune");
  await section.getByRole("button", { name: "Put Opulent first" }).click();
  await expect(section.getByRole("status")).toHaveText("Opulent reaches 2 later Remnants.");
  const term = page.getByRole("button", { name: "Runic Modifier", exact: true });
  await term.focus();
  await page.keyboard.press("Enter");
  const popup = page.getByRole("dialog", { name: "Runic Modifier" });
  await expect(popup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(term).toBeFocused();
  await page.locator("#field-guide").getByRole("button", { name: "Runeshape", exact: true }).click();
  await page.getByRole("dialog", { name: "Runeshape" }).getByRole("link", { name: "See wave order" }).click();
  await expect(page.getByRole("dialog", { name: "Runeshape" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Wave order within one Remnant" })).toBeInViewport();
  await page.getByRole("searchbox").fill("vaal relic");
  await result.click();
  await expect(page).toHaveURL(/reference\/expedition#blast-order$/);
  await expect(page.locator("#blast-order h2")).toBeInViewport();
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(audit.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([]);
  await page.setViewportSize({ width: 820, height: 850 });
  await page.goto("/reference/expedition");
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(820);
  await page.screenshot({ path: evidence + "tablet-guide.png", fullPage: true, caret: "initial" });
});

test("the expedition guide fits a narrow touch viewport", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    ...devices["iPhone SE"], viewport: { width: 320, height: 740 }, reducedMotion: "reduce", baseURL,
  });
  try {
    const page = await context.newPage();
    await page.goto("/reference/expedition");
    await page.getByRole("button", { name: "Open navigation" }).tap();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Expedition & Remnants" })).toBeVisible();
    await page.getByRole("button", { name: "Close navigation" }).tap();
    await page.locator("#field-guide").getByRole("button", { name: "Runeshape", exact: true }).tap();
    await expect(page.getByRole("dialog", { name: "Runeshape" })).toBeVisible();
    await page.getByRole("button", { name: "Close definition" }).tap();
    await expect(page.getByRole("dialog", { name: "Runeshape" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: ".local/evidence/expedition/mobile-guide.png", fullPage: true, caret: "initial" });
    const section = page.locator("#remnant-order");
    await section.screenshot({ path: ".local/evidence/expedition/mobile-sequence.png", ...sectionScreenshot });
    await section.getByRole("button", { name: "Move Opulent to second" }).tap();
    await expect(section.getByRole("status")).toHaveText("Opulent reaches 1 later Remnant.");
    await expect(section.getByRole("list", { name: "Remnants in blast order" })).toContainText("7+ rune recipe");
    await page.getByRole("button", { name: "Sources", exact: true }).tap();
    await expect(page.locator("#sources ul")).toBeVisible();
    const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(audit.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target) }))).toEqual([]);
  } finally {
    await context.close();
  }
});
