import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, rename, rmdir, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

const maxBytes = 32 * 1024;
const prefix = "Regexile Companion v1 ";
const digest = (data: Buffer) => prefix + createHash("sha256").update(data).digest("hex");

function unavailable() {
  return new Error("A pasta de compartilhamento local está indisponível.");
}

function unmanaged() {
  return new Error("A ficha local foi alterada ou não pertence ao Regexile. Mova o arquivo antes de publicar.");
}

async function paths(create: boolean) {
  const local = process.env.LOCALAPPDATA;
  if (!local || !isAbsolute(local) || /^[\\/]{2}/.test(local)) throw unavailable();
  const base = join(local, "Regexile");
  const shared = join(base, "Shared");
  for (const dir of [local, base, shared]) {
    if (create && dir !== local) await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory()) throw unavailable();
  }
  // Keep the integrity receipt outside the folder selected in a local project.
  return {
    base,
    sheet: join(shared, "atual.md"),
    receipt: join(base, "companion-share.sha256"),
    lock: join(base, ".companion-share.lock"),
  };
}

type Paths = Awaited<ReturnType<typeof paths>>;

async function boundedFile(file: string, limit: number) {
  const info = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw unavailable();
  });
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw unmanaged();
  const handle = await open(file, "r");
  try {
    const opened = await handle.stat();
    if (opened.dev !== info.dev || opened.ino !== info.ino) throw unmanaged();
    const data = Buffer.alloc(info.size + 1);
    const { bytesRead } = await handle.read(data, 0, data.length, 0);
    if (bytesRead !== info.size) throw unmanaged();
    return data.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function approved(p: Paths) {
  const receipt = await boundedFile(p.receipt, prefix.length + 64);
  const data = await boundedFile(p.sheet, maxBytes);
  if (receipt && (!receipt.toString().startsWith(prefix) ||
    !/^[a-f0-9]{64}$/.test(receipt.toString().slice(prefix.length)))) throw unmanaged();
  if (data && digest(data) !== receipt?.toString()) throw unmanaged();
  return { data, receipt };
}

// Readers never create directories or return unreviewed edits. A partial
// replacement is unavailable until data and receipt agree again.
export async function readSheet(): Promise<string | null> {
  try {
    return (await approved(await paths(false))).data?.toString() ?? null;
  } catch {
    return null;
  }
}

// Stage outside Shared so the local project can only see the published file.
async function replace(p: Paths, target: string, data: Buffer, exists: boolean) {
  const temp = join(p.base, randomUUID() + ".tmp");
  const file = await open(temp, "wx", 0o600);
  try {
    try {
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    if (exists) await rename(temp, target);
    else await link(temp, target); // First publish cannot clobber a competing file.
  } finally {
    await unlink(temp).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw unavailable();
    });
  }
}

async function change(data: Buffer | null) {
  const p = await paths(true).catch(() => { throw unavailable(); });
  await mkdir(p.lock).catch(() => {
    throw new Error("Compartilhamento ocupado ou indisponível. Tente novamente.");
  });
  try {
    const current = await approved(p);
    if (data) {
      await replace(p, p.sheet, data, !!current.data);
      await replace(p, p.receipt, Buffer.from(digest(data)), !!current.receipt);
    } else {
      if (current.data) await unlink(p.sheet);
      if (current.receipt) await unlink(p.receipt);
    }
    return p.sheet;
  } catch (error) {
    if (error instanceof Error && !("code" in error)) throw error;
    throw unavailable();
  } finally {
    await rmdir(p.lock).catch(() => { throw unavailable(); });
  }
}

export async function publishSheet(markdown: string): Promise<string> {
  if (!markdown.trim() || markdown.includes("\0") || Buffer.byteLength(markdown) > maxBytes) {
    throw new Error("A ficha deve conter texto de até 32 KiB.");
  }
  return change(Buffer.from(markdown));
}

export async function revokeSheet(): Promise<void> {
  await change(null);
}
