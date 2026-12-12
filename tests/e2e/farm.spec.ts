import { expect, test } from "@playwright/test";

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
  await session.getByRole("combobox", { name: "Active Tablet slots" }).selectOption("3");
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
  await session.getByRole("combobox", { name: "Source" }).selectOption("manual");
  await field("Received for 1 unit").fill("10");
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
  await expect(session.getByText("Net cash", { exact: true }).locator("..").locator("dd")).toHaveText("-21");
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
