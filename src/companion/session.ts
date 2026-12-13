import { lstat, open } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";

const maxTail = 64 * 1024;
const maxAgeMs = 30 * 60 * 1000;

// Only consume complete, timestamped client records. Never search for
// fragments in arbitrary messages, which can include chat or pasted content.
const record = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) \d{1,20} [a-fA-F0-9]{1,16} \[(DEBUG|INFO) Client (\d{1,10})\] (.+)$/;
const generated = /^Generating level ([1-9]\d?) area "(G[1-6]_\d{1,2}(?:_\d{1,2}){0,2})" with seed \d{1,20}$/;
const levelUp = /^: [\p{L}\p{N}_]{1,48} \([\p{L} ]{2,40}\) is now level ([1-9]\d?|100)\.?$/u;

function hints(lines: string[], now: number): string[] {
  let client: string | undefined;
  let area = "";
  let level = "";
  for (const line of lines) {
    if (line.length > 380) continue;
    const m = record.exec(line);
    if (!m) continue;
    const [, y, month, day, hh, mm, ss, type, pid, message] = m;
    // Timestamps in Client.txt use local wall time. Reject calendar rollover.
    const date = new Date(+y, +month - 1, +day, +hh, +mm, +ss);
    const age = now - date.getTime();
    if (age < 0 || age > maxAgeMs || date.getFullYear() !== +y || date.getMonth() !== +month - 1 ||
      date.getDate() !== +day || date.getHours() !== +hh || date.getMinutes() !== +mm || date.getSeconds() !== +ss) continue;
    if (pid !== client) {
      client = pid;
      area = level = "";
    }
    if (type === "DEBUG" && message.startsWith("Generating level ")) {
      const event = generated.exec(message);
      // A later unknown area invalidates an earlier campaign area.
      area = event ? "Área gerada às " + hh + "h" + mm + " · " + event[2] + " (nível da área " + event[1] + ")." : "";
    } else if (type === "INFO") {
      const event = levelUp.exec(message);
      if (event) level = "Evento de nível " + event[1] + " às " + hh + "h" + mm + " (personagem não confirmado).";
    }
  }
  return [area, level].filter(Boolean);
}

/** One on-demand tail read. No automatic discovery, watcher, cursor or raw log export. */
export async function readSession(path: string): Promise<string[]> {
  if (!isAbsolute(path) || /^[\\/]{2}/.test(path) || basename(path).toLowerCase() !== "client.txt") return [];
  try {
    const file = await lstat(path);
    if (!file.isFile() || file.nlink !== 1 || !file.size) return [];
    const handle = await open(path, "r");
    try {
      const info = await handle.stat();
      if (info.ino !== file.ino || info.dev !== file.dev || info.size < file.size) return [];
      const offset = Math.max(0, info.size - maxTail);
      const data = Buffer.alloc(info.size - offset);
      const { bytesRead } = await handle.read(data, 0, data.length, offset);
      const lines = data.toString("utf8", 0, bytesRead).split(/\r?\n/);
      return hints(lines.slice(offset ? 1 : 0, -1), Date.now());
    } finally {
      await handle.close();
    }
  } catch {
    return [];
  }
}
