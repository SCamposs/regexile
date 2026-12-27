import { expect, test } from "@playwright/test";

test("catalogue density, mixed categories and keyboard focus after removing favorites", async ({page}) => {
  await page.setViewportSize({width:1366, height:768});
  await page.goto("/maps");
  await page.evaluate(() => document.fonts.ready);
  const rows = page.locator(".catalogue-list .regex-entry");
  await expect(rows.nth(3)).toBeInViewport({ratio:1});
  const actions = rows.first().locator(".row-actions, .pattern-bar > .copy-button");
  const centers = await actions.evaluateAll(nodes=>nodes.map(node=>{
    const rect = node.getBoundingClientRect();
    return rect.y + rect.height/2;
  }));
  expect(centers).toHaveLength(2);
  expect(Math.abs(centers[0]-centers[1])).toBeLessThan(1);
  await expect(rows.locator(".entry-category")).toHaveCount(0);
  const stars = rows.getByRole("button", {name:/^Favorite /});
  await page.setViewportSize({width:390,height:844});
  const short = rows.first().locator(".pattern-bar");
  const button = await short.locator("button").boundingBox();
  const code = await short.locator("code").boundingBox();
  expect(button!.height).toBeGreaterThanOrEqual(44);
  expect(button!.x).toBeGreaterThan(code!.x+code!.width);
  expect(button!.y).toBeLessThan(code!.y+code!.height);
  await page.setViewportSize({width:320,height:844});
  expect(await rows.evaluateAll(entries=>entries.every(row=>row.scrollWidth<=row.clientWidth))).toBe(true);
  await page.setViewportSize({width:1366,height:768});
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

test("catalogue layouts are exclusive at the tablet breakpoint", async ({page}) => {
  for (const path of ["/maps", "/tablets/general"]) {
    await page.goto(path);
    const row = page.locator(".catalogue-list article").first();
    for (const width of [874,875,876]) {
      await page.setViewportSize({width,height:900});
      await expect(row.locator(".entry-topline")).toHaveCSS("display",width > 875 ? "contents" : "flex");
      await expect(row.locator(".pattern-bar")).toHaveCSS("display",width > 875 ? "contents" : "flex");
      expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  }
});

test("compound searches preserve selectable text and room for individual filters",async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/maps?q=ritual");
  await page.getByRole("button",{name:"Multi-Pattern"}).click();
  const row = page.locator("#maps-ritual-pack-size-monster-rarity-25");
  await row.getByRole("button",{name:/Individual filters/}).click();
  const code = row.locator(".pattern-bar > code");
  const selected = await code.evaluate(el=>{
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const text = selection.toString();
    selection.removeAllRanges();
    return text;
  });
  expect(selected).toBe(await code.getAttribute("title"));
  const badge = await row.locator(".entry-badge").boundingBox();
  const actions = await row.locator(".row-actions").boundingBox();
  expect(Math.abs(badge!.y+badge!.height/2-actions!.y-actions!.height/2)).toBeLessThan(1);
  const individual = row.locator(".requirement-pattern").first();
  await expect(individual).toBeVisible();
  expect(await individual.locator("code").evaluate(el=>el.clientWidth)).toBeGreaterThan(300);
});
