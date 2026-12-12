import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { readSession } from "../../src/companion/session";

const area = 'Generating level 14 area "G1_7" with seed 1827272';
const level = ": Example_Player (Deadeye) is now level 15";
const now = new Date(2026, 11, 12, 13, 0, 0).getTime();
function line(message: string, type = "INFO", at = "12:55:01", pid = 123) {
  return "2026/12/12 " + at + " 13665296 3ef23348 [" + type + " Client " + pid + "] " + message + "\r\n";
}

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "regexile-events-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  t.mock.method(Date, "now", () => now);
  const path = join(dir, "Client.txt");
  return async (text: string) => {
    await writeFile(path, text);
    return readSession(path);
  };
}

test("last signals never carry names, seed, chat, raw log, ID of player or location inferred from free text", async t => {
  const read = await fixture(t);
  const input = line(": Example_Player (Deadeye) is now level 14") + line(area, "DEBUG") + line(level)
    + line("@From Secret: " + level) + line("Connecting to instance server at 192.0.2.1")
    + line("#Someone: " + area, "DEBUG") + line("[SCENE] Set Source [Secret_Name]");
  assert.deepEqual(await read(input), [
    "Área gerada às 12h55 · G1_7 (nível da área 14).",
    "Evento de nível 15 às 12h55 (personagem não confirmado).",
  ]);
  assert.deepEqual(await read(input + line(area.replace("G1_7", "HideoutSomeName"), "DEBUG")), [
    "Evento de nível 15 às 12h55 (personagem não confirmado).",
  ]);
  assert.deepEqual(await read(input + line("Starting", "INFO", "12:56:02", 124)), []);
});

test("rejects stale, future, unrecognized language, incomplete and out-of-bounds events", async t => {
  const read = await fixture(t);
  const input = line(level, "INFO", "12:29:59") + line(area, "DEBUG", "13:01:00")
    + line(": Exemplo (Deadeye) chegou ao nível 17") + line(level.replace("15", "101"))
    + line("Prefix " + area, "DEBUG") + line(area, "DEBUG").trimEnd();
  assert.deepEqual(await read(input), []);
  assert.deepEqual(await read(line(level) + "a".repeat(70 * 1024) + "\n"), []);
  assert.deepEqual(await read("a".repeat(70 * 1024) + "\n" + line(level)), [
    "Evento de nível 15 às 12h55 (personagem não confirmado).",
  ]);
  assert.deepEqual(await readSession("Client.txt"), []);
  assert.deepEqual(await readSession(join(tmpdir(), "not-a-log")), []);
});
