import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import test from "node:test";
import { promisify } from "node:util";
import { getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";

const run = promisify(execFile);

test("service restart, v1 migration, backup, conflicts and failed writes survive process boundaries", async t => {
  // Native SQLite handles may outlive db.close() on Windows. Each phase exits
  // before the next opens the same isolated, newly named file.
  const db = `.local/storage-${randomUUID()}.db`;
  t.after(async () => {
    for (const suffix of ["", "-wal", "-shm", "-journal"]) await rm(db + suffix, { force: true });
  });
  for (const phase of ["seed", "restart", "verify"]) {
    const { stdout } = await run(process.execPath, ["--import", "tsx", "tests/storage/phase.ts", phase], {
      windowsHide: true, timeout: 60_000,
      env: {
        ...getDefaultEnvironment(), NODE_ENV: "test",
        REGEXILE_DB_URL: "file:" + db, REGEXILE_ENGINE: "off",
      },
    });
    assert.equal(stdout.trim(), phase + " passed");
  }
});
