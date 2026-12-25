import { expect, test } from "@playwright/test";

const endpoint = "**/api/workspace";
const retry = { name:"Retry", exact:true };

test("access and configuration failures do not suggest a retry", async ({page}) => {
  for (const [status, code] of [[403,"ORIGIN"],[503,"CONFIG"],[503,"HOST"]] as const) {
    await page.route(endpoint, route=>route.fulfill({
      status, json:{code,error:"Check host settings · "+code},
    }), {times:1});
    await page.goto("/builds");
    await expect(page.locator(".private-tools").getByRole("alert")).toHaveText("Check host settings · "+code);
    await expect(page.getByRole("button",retry)).toHaveCount(0);
    await expect(page.getByLabel("Workspace key")).toHaveCount(0);
  }
});

test("a transient failure retries the read, then an invalid key keeps the unlock form", async ({page}) => {
  await page.route(endpoint, route=>route.fulfill({
    status:503, json:{code:"TEMPORARY",error:"Temporarily unavailable"},
  }), {times:1});
  await page.goto("/builds");
  await page.getByRole("button",retry).click();
  await page.getByLabel("Workspace key").fill("invalid");
  await page.getByRole("button",{name:"Unlock workspace"}).click();
  await expect(page.locator(".private-tools").getByRole("alert")).toContainText("Invalid workspace key");
  await expect(page.getByLabel("Workspace key")).toBeVisible();
  await expect(page.getByRole("button",retry)).toHaveCount(0);
});

test("a storage failure after login still lets the user lock the session", async ({page}) => {
  await page.goto("/builds");
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_READ_KEY!);
  await page.route(endpoint, route=>route.request().postDataJSON().action==="workspace"
    ? route.fulfill({status:503,json:{code:"CONFIG",error:"Configure storage"}})
    : route.continue(), {times:2});
  await page.getByRole("button",{name:"Unlock workspace"}).click();
  await expect(page.locator(".private-tools").getByRole("alert")).toHaveText("Configure storage");
  await expect(page.getByRole("button",retry)).toHaveCount(0);
  await page.getByRole("button",{name:"Lock",exact:true}).click();
  await expect(page.getByLabel("Workspace key")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Workspace key")).toBeVisible();
});

test("host calculation capability matches the authenticated response", async ({page}) => {
  await page.goto("/builds");
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_READ_KEY!);
  const read = page.waitForResponse(response=>response.url().endsWith("/api/workspace") &&
    response.request().postDataJSON().action==="workspace");
  await page.getByRole("button",{name:"Unlock workspace"}).click();
  const {canCalculate} = await (await read).json();
  expect(typeof canCalculate).toBe("boolean");
  await expect(page.getByText(canCalculate ? /PoB2 configured/ : /Direct comparisons and projections only/)).toBeVisible();
});
