import { expect, test } from "@playwright/test";
import { getRegexEntry } from "../../src/content/regex";
import { canonical } from "../../src/domain/regex";

for (const path of ["/maps", "/farms/ritual"]) {
  test(path + " announces only counts and keyboard copy outcomes in persistent regions", async ({ page }) => {
    await page.goto(path);
    const search = page.getByRole("searchbox", { name: "Search regexes and farm guides" });
    await expect(search).toHaveAttribute("aria-keyshortcuts", /\//, {timeout: 15_000});
    await page.keyboard.press("/");
    await expect(search).toBeFocused();

    // Watch the original node. A region mounted with the first result already inside
    // can look correct in a snapshot while missing its first live update.
    const summary = page.locator('main p[role="status"], main p[aria-live="polite"]');
    const changes = await summary.evaluateHandle(node => {
      const messages: string[] = [];
      new MutationObserver(() => messages.push(node.textContent ?? ""))
        .observe(node, { subtree: true, childList: true, characterData: true });
      return messages;
    });
    const expected: string[] = [];
    for (const [query, count, text] of [
      ["Wombgift", 4, "4 regex matches · 0 current · 1 archived"],
      ["nogibberish", 0, "0 regex matches · 0 current · 0 archived"],
      ["Ritual 25", 3, "3 regex matches · 1 current · 2 archived"],
    ] as const) {
      await search.fill(query);
      await expect(summary).toHaveText(text);
      await expect(search).toBeFocused();
      await expect(page.locator(".search-result-wrap")).toHaveCount(count);
      await expect(page.locator(':is([aria-live], [role=status], [role=alert]) .search-result-wrap')).toHaveCount(0);
      expected.push(text);
      expect(await changes.jsonValue()).toEqual(expected);
    }

    const row = page.getByRole("article").filter({ hasText: "Ritual: 25%+ Pack Size + Monster Rarity" });
    const value = canonical(getRegexEntry("maps-ritual-pack-size-monster-rarity-25")!);
    const button = row.getByRole("button", { name: "Copy Waystone regex: " + value, exact: true });
    const status = row.locator(".pattern-bar").getByRole("status");
    await expect(status).toBeEmpty();
    // Isolate the clipboard, including the legacy fallback. Only the first write succeeds.
    const writes = await page.evaluateHandle(() => {
      const values: string[] = [];
      Object.defineProperty(navigator, "clipboard", { value: {
        async writeText(text: string) {
          values.push(text);
          if (values.length > 1) throw new DOMException("Denied", "NotAllowedError");
        },
      } });
      document.execCommand = () => false;
      return values;
    });
    const width = await button.evaluate(el=>el.clientWidth);
    for (const message of ["Regex copied.", "Copy failed. Select and copy the regex manually."]) {
      await button.press("Enter");
      await expect(status).toHaveText(message);
      expect(await button.evaluate(el=>el.clientWidth)).toBe(width);
      await expect(page.getByRole("status").filter({ hasText: message })).toHaveCount(1);
      await expect(button).toBeFocused();
      await expect(status).toBeEmpty();
    }
    expect(await writes.jsonValue()).toEqual([value, value]);
    expect(await changes.jsonValue()).toEqual(expected);
  });
}
