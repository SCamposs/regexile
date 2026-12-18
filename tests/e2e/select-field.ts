import type { Locator } from "@playwright/test";

export async function chooseOption(trigger: Locator, choice: string | { index: number }) {
  await trigger.click();
  const list = trigger.page().getByRole("listbox");
  if (typeof choice === "string") {
    await list.locator(`[role="option"][data-value=${JSON.stringify(choice)}]`).click();
  } else {
    await list.getByRole("option").nth(choice.index).click();
  }
}
