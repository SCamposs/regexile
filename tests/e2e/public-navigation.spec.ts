import { expect, test } from "@playwright/test";

test("catalogue density, mixed categories and keyboard focus after removing favorites", async ({page}) => {
  await page.setViewportSize({width:1366, height:768});
  await page.goto("/maps");
  await page.evaluate(() => document.fonts.ready);
  const rows = page.locator(".catalogue-list .regex-entry");
  await expect(rows.nth(3).locator(".pattern-bar")).toBeInViewport({ratio:1});
  await expect(rows.locator(".entry-category")).toHaveCount(0);
  const stars = rows.getByRole("button", {name:/^Favorite /});
  await stars.first().click();
  await stars.nth(1).click();
  const saved = page.getByRole("button", {name:"Favorites",exact:true});
  await saved.click();
  await expect(rows).toHaveCount(2);
  await stars.first().press("Space");
  await expect(rows).toHaveCount(1);
  await expect(stars.first()).toBeFocused();
  await page.keyboard.press("Space");
  await expect(saved).toBeFocused();
  await page.goto("/tablets/general");
  await expect(rows.locator(".entry-category").filter({hasText:"General Tablet"})).toHaveCount(0);
  await expect(rows.locator(".entry-category").filter({hasText:"Ritual Tablet"}).first()).toBeVisible();
});

test("search jumps and a drawer crossing the desktop breakpoint keep controls usable", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.goto("/maps?q=ritual");
  const shortcuts = page.getByRole("navigation", {name:"Jump to results"});
  await expect(page.locator(".catalogue-list article").first()).toBeInViewport();
  await shortcuts.getByText("Archived guides").click();
  await expect(page.locator("#archived-results")).toBeInViewport();
  await shortcuts.getByText("Regexes").click();
  await expect(page.locator(".catalogue-list article").first()).toBeInViewport();
  await page.getByRole("button", {name:"Clear search text"}).click();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.getByRole("button", {name:"Open navigation"}).click();
  const drawer=page.getByRole("dialog",{name:"Regexile navigation"});
  await drawer.getByRole("button",{name:"Tablets"}).click();
  await page.setViewportSize({width:1121, height:844});
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await expect.poll(()=>page.evaluate(()=>getComputedStyle(document.body).overflowY)).not.toBe("hidden");
});

test("farm shortcuts open the planner, calculator, Waystones and Opulent example", async ({page}) => {
  await page.goto("/farms");
  await page.getByRole("link", {name:"Plan a session"}).click();
  await expect(page.locator("#session")).toBeInViewport();
  await page.getByRole("button",{name:"Hide planner"}).click();
  const nav = page.getByRole("navigation",{name:"On this page"});
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:800});
    await nav.getByRole("link",{name:"Deferral calculator"}).click();
    const panel=page.locator("#deferral-calculator");
    await expect(panel.getByRole("heading",{name:"Deferral calculator"})).toBeInViewport();
    const labels=panel.getByRole("combobox").locator("span").or(page.getByRole("tab").locator("small"));
    await expect.poll(()=>labels.evaluateAll(items=>items.filter(item=>item.clientWidth && item.scrollWidth>item.clientWidth+1).map(item=>item.textContent))).toEqual([]);
    await panel.getByText("Back to shortcuts").click();
    await expect(nav).toBeInViewport();
  }
  await nav.getByRole("link",{name:"Waystone filters",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Copy Waystone filters"})).toBeInViewport();
  await page.goto("/reference/expedition");
  await nav.getByRole("link",{name:"Opulent example"}).click();
  await expect(page.locator("#opulent-order h3")).toBeInViewport();
});
