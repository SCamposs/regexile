import assert from "node:assert/strict";
import { link, mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { publishSheet, readSheet, revokeSheet } from "../../src/companion/share";

async function isolated(t: TestContext) {
  const original = process.env.LOCALAPPDATA;
  const root = await mkdtemp(join(tmpdir(), "regexile-share-"));
  process.env.LOCALAPPDATA = root;
  t.after(async () => {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    await rm(root, { recursive: true, force: true });
  });
  return { root, dir: join(root, "Regexile", "Shared") };
}

test("only the latest approved Markdown is in Shared, reads do not create files, revocation is idempotent", async t => {
  const { dir, root } = await isolated(t);
  assert.equal(await readSheet(), null);
  assert.deepEqual(await readdir(root), []);
  const path = await publishSheet("# Primeira ficha");
  assert.equal(path, join(dir, "atual.md"));
  assert.equal(await readSheet(), "# Primeira ficha");
  const next = "# Ficha revisada\n\nNível 45";
  assert.equal(await publishSheet(next), path);
  assert.equal(await readSheet(), next);
  assert.equal(await readFile(path, "utf8"), next);
  assert.deepEqual(await readdir(dir), ["atual.md"]);
  await revokeSheet();
  await revokeSheet();
  assert.equal(await readSheet(), null);
  assert.deepEqual(await readdir(dir), []);
});

test("unmanaged and edited files are neither shared, overwritten nor deleted", async t => {
  const { dir } = await isolated(t);
  await mkdir(dir, { recursive: true });
  const path = join(dir, "atual.md");
  for (const managed of [false, true]) {
    if (managed) await publishSheet("OK");
    await writeFile(path, "private");
    assert.equal(await readSheet(), null);
    await assert.rejects(publishSheet("new"), /alterada/);
    await assert.rejects(revokeSheet(), /alterada/);
    assert.equal(await readFile(path, "utf8"), "private");
    await unlink(path);
  }
  await publishSheet("reviewed");
  assert.equal(await readSheet(), "reviewed");
});

test("UTF-8 byte limits and filesystem aliases fail closed", async t => {
  const { root } = await isolated(t);
  const max = "á".repeat(16 * 1024);
  const path = await publishSheet(max);
  for (const invalid of [" ", "\0", max + "x"]) await assert.rejects(publishSheet(invalid), /32 KiB/);
  assert.equal(await readSheet(), max);
  const alias = join(root, "alias");
  await link(path, alias);
  assert.equal(await readSheet(), null);
  await assert.rejects(revokeSheet(), /alterada/);
  await unlink(alias);
  assert.equal(await readSheet(), max);
  delete process.env.LOCALAPPDATA;
  assert.equal(await readSheet(), null);
  await assert.rejects(publishSheet("test"), /indisponível/);
});

test("the publisher preserves a foreign receipt and serializes competing writes", async t => {
  const { root, dir } = await isolated(t);
  await mkdir(dir, { recursive: true });
  const receipt = join(root, "Regexile", "companion-share.sha256");
  const foreign = "f".repeat(64);
  await writeFile(receipt, foreign);
  await assert.rejects(publishSheet("first"), /alterada/);
  await assert.rejects(revokeSheet(), /alterada/);
  assert.equal(await readFile(receipt, "utf8"), foreign);
  await unlink(receipt);
  await publishSheet("first");
  await mkdir(join(root, "Regexile", ".companion-share.lock"));
  await assert.rejects(publishSheet("second"), /ocupado/);
  assert.equal(await readSheet(), "first");
});
