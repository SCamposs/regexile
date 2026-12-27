import { chooseOption } from "./select-field";
import { expect, test } from "@playwright/test";

test("the archive preserves guides, historical copies, legacy fragments and favorites", async ({ page }) => {
  const preview = ".local/evidence/farm-archive/";
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/farms");
  const list = page.getByRole("list", { name: "Current farm guides" });
  const current = list.getByRole("link", { name: /Head of the King Omen Farm/ });
  const archiveAction = page.getByRole("link", { name: "Browse archive" });
  await expect(current).toBeVisible();
  const art = list.getByRole("listitem").filter({has:page.getByRole("link", { name: /Head of the King Omen Farm/ })}).locator("img");
  await expect(art).toHaveCount(1);
  await expect(art).toHaveAttribute("src", "/reference/farms/ritual-altar.svg");
  await art.evaluate((image: HTMLImageElement) => image.decode());
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: preview + "farm-catalog.png", caret: "initial" });
  const background = await current.evaluate(el => getComputedStyle(el).backgroundColor);
  await current.hover();
  await expect.poll(() => current.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(background);
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => list.evaluate(el => {
      const header = document.getElementById("page-title")?.closest("section");
      const action = el.parentElement?.querySelector('a[href="/farms/archive"]');
      if (!header || !action) return 0;
      const { top, bottom } = el.getBoundingClientRect();
      return Math.min(top - header.getBoundingClientRect().bottom, action.getBoundingClientRect().top - bottom);
    })).toBeGreaterThanOrEqual(12);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  const navigation = page.getByRole("navigation", { name: "Regexile navigation" });
  await expect(navigation.locator('a[href^="/farms/current/"]')).toHaveCount(0);
  await expect(navigation.getByRole("link", { name: "Current farms" })).toHaveAttribute("aria-current", "page");
  const archiveLink = navigation.getByRole("link", { name: "Archive", exact: true });
  await expect(archiveLink.locator("..")).toHaveClass("sidebar-archive");
  await current.click();
  await expect(navigation.getByRole("link", { name: "Current farms" })).toHaveAttribute("data-active", "true");
  await page.getByRole("main").getByRole("link", { name: "Current farms", exact: true }).click();
  await expect(page).toHaveURL(/\/farms$/);
  await archiveAction.click();
  const archive = page.getByRole("list", { name: "Archived farms" });
  await expect(archive.getByRole("listitem")).toHaveCount(4);
  await expect(archive.getByText(/Archived · PoE2 0.5.5/)).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: preview + "archive-desktop.png", caret: "initial" });
  for (const slug of ["ritual", "catalyst", "abyss-rares", "fractured-orb"]) {
    await archive.locator(`a[href="/farms/archive/0.5.5/${slug}"]`).click();
    await expect(page.getByRole("navigation", { name: "Archived revision" })).toContainText("Archived · PoE2 0.5.5");
    await expect(archiveLink).toHaveAttribute("data-active", "true");
    await expect(page.getByRole("group", { name: "Farm flow" })).toBeVisible();
    await page.getByRole("navigation", { name: "Archived revision" }).getByRole("link", { name: "Archive", exact: true }).click();
  }
  await page.setViewportSize({ width: 320, height: 780 });
  await page.screenshot({ path: preview + "archive-mobile.png", fullPage: true, caret: "initial" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Archive", exact: true })).toBeVisible();
  await page.getByRole("dialog").screenshot({ path: preview + "navigation-mobile.png" });
  await page.getByRole("dialog").getByRole("link", { name: "Current farms" }).click();
  await expect(page).toHaveURL(/\/farms$/);

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => document.documentElement.setAttribute("data-test-copy", text) },
    });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/farms/archive/0.5.5/abyss-rares");
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: preview + "abyss-rares-0.5.5.png", caret: "initial" });
  const filter = page.locator("article.regex-entry").filter({ has: page.getByRole("heading", { name: "Two Additional Random Modifiers", exact: true }) });
  await filter.getByRole("button", { name: 'Copy: "2 additional random"', exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-test-copy", '"2 additional random"');
  await page.goto("/farms/ritual?section=setup#farm-section-0");
  await expect(page).toHaveURL(/\/farms\/ritual\?section=setup#farm-section-0$/);
  await expect(page.locator("#farm-section-0")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Plan a session" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Archived revision" })).toContainText("Archived · PoE2 1.0.0");
  const favorite = page.getByRole("button", { name: /^Favorite Ritual: 25%/ });
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await page.goto("/maps");
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
});

test("prepare a Catalyst run, resolve a missing roll, save and resume a private map", async ({ page }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const field = (name: string) => /^(Tablet \d|Waystone)$/.test(name)
    ? page.getByRole("textbox", { name, exact:true }) : page.getByLabel(name, { exact: true });
  const session = page.getByRole("group", { name: "Farm session", exact: true });
  const open = async () => {
    await button("Plan a session").click();
    await expect(field("Workspace key").or(session)).toBeVisible();
    if (await field("Workspace key").isVisible()) {
      await field("Workspace key").fill(process.env.REGEXILE_TEST_KEY!);
      await button("Unlock workspace").click();
    }
    await expect(session).toBeVisible();
  };
  async function save() {
    await button("Save session").click();
    await expect(session.getByText("Session saved.", { exact: true })).toBeVisible();
  }

  await page.goto("/farms/catalyst");
  await open();
  await button("New session").click();
  await field("Session name").fill("City transit E2E");
  await field("Atlas context").fill("Synthetic test region, route east");
  await chooseOption(session.getByRole("combobox", { name: "Active Tablet slots" }), "3");
  // Synthetic pastes. The game itself is never opened.
  await field("Waystone").fill("Rarity: Rare\nWaystone (Tier 15)");
  const single = "Breach Tablet\n30% increased Quantity of Hiveblood found in Map";
  const full = single + "\n40% increased Quantity of Wombgifts found in Map";
  await field("Tablet 1").fill(full);
  await field("Tablet 2").fill(single);
  await field("Tablet 3").fill(full);
  await expect(session.getByText("Item requirements unmet", { exact: true })).toBeVisible();
  await field("Tablet 2").fill(full+"\nWombgifts have 10% chance to drop one Level higher in Map");
  await expect(session.getByText(/Tablet 2 · Too many suffixes/)).toBeVisible();
  await field("Tablet 2").fill(full);
  await expect(session.getByText("Item requirements met", { exact: true })).toBeVisible();
  // Fit the full panel below the sticky header for the element capture.
  const size=page.viewportSize()!;
  const panel=await session.boundingBox();
  await page.setViewportSize({...size,height:Math.ceil(panel!.height)+140});
  await session.evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-90));
  await expect.poll(async()=>(await session.boundingBox())!.y).toBeGreaterThan(70);
  await session.screenshot({path:".local/evidence/after/farm-planner.png",animations:"disabled"});
  await page.setViewportSize(size);
  const prep = session.getByRole("group", { name: /^Preparation/ }).getByRole("checkbox");
  for (const box of await prep.all()) await box.check();
  await save();

  await button("Run map").click();
  await session.getByRole("checkbox", { name: "Complete Breaches en route" }).check();
  await button("Add private log").click();
  await field("League").first().fill("Synthetic test league");
  await field("Active minutes").fill("12");
  await session.getByText("Currency conversion", { exact: true }).click();
  await chooseOption(session.getByRole("combobox", { name: "Source" }), "manual");
  await field("Received for 1 unit").fill("10.5");
  await button("Preview rate").click();
  await button("Use in log").click();
  await expect(button("Remove Divine Orb rate")).toBeVisible();
  await button("Add cost").click();
  await field("Resource").fill("Breach charges");
  await field("Total paid").fill("3");
  await session.getByRole("group", { name: "Cost 1" }).getByLabel("Currency").fill("Divine Orb");
  await button("Add loot").click();
  await field("Drop").fill("Test catalyst");
  await field("Collected").fill("3");
  await field("Units sold").fill("2");
  await field("Total sales").fill("9");
  await field("Stock price per unit").fill("4");
  await expect(session.getByText("In stock · 1", { exact: true })).toBeVisible();
  await expect(session.getByText("Net cash", { exact: true }).locator("..").locator("dd")).toHaveText("-22.5");
  await save();

  await page.reload();
  await open();
  await expect(field("Session name")).toHaveValue("City transit E2E");
  await expect(session.getByRole("checkbox", { name: "Complete Breaches en route" })).toBeChecked();
  await expect(field("Total sales")).toHaveValue("9");
  await expect(button("Remove Divine Orb rate")).toBeVisible();
  await expect(session.getByText("Maps completed · 0", { exact: true })).toBeVisible();
  await button("Finish map").click();
  await expect(session.getByText("Maps completed · 1", { exact: true })).toBeVisible();
  await expect(session.getByRole("checkbox", { name: "Complete Breaches en route" })).not.toBeChecked();
  await button("Prepare").click();
  await expect(field("Tablet 2")).toHaveValue(full);
  await expect(prep.first()).toBeChecked();
  await save();
  await button("Repeat setup").click();
  await expect(session.getByText("Maps completed · 0", { exact: true })).toBeVisible();
  await expect(field("Tablet 2")).toHaveValue(full);
  await expect(prep.first()).not.toBeChecked();
  await expect(button("Add private log")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(session).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("duplicate Waystones keep the Ritual editor open and the draft intact", async ({page})=>{
  await page.goto("/farms/ritual");
  await page.getByRole("button",{name:"Plan a session"}).click();
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_TEST_KEY!);
  await page.getByRole("button",{name:"Unlock workspace"}).click();
  await page.getByRole("button",{name:"New session"}).click();
  const stone=page.getByRole("textbox",{name:"Waystone",exact:true});
  const text="Waystone (Tier 15)\nPack Size: +30%\nMonster Rarity: +40%";
  await stone.fill(text+"\nWaystone (Tier 15)");
  await expect(page.getByText(/Check one Waystone at a time/)).toBeVisible();
  await expect(stone).toHaveValue(text+"\nWaystone (Tier 15)");
  await stone.fill(text);
  await expect(page.getByText(/Check one Waystone at a time/)).toHaveCount(0);
  await expect(stone).toHaveValue(text);
});
