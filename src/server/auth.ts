import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const users = z.array(z.strictObject({
  userId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
  token: z.string().regex(/^[!-~]{32,512}$/),
  canWrite: z.boolean(),
})).max(1000);
export type Identity = { userId: string; canWrite: boolean };
function accounts() {
  try {
    const data = users.parse(JSON.parse(process.env.REGEXILE_USERS || "[]"));
    return new Set(data.map(u => u.token)).size === data.length ? data : [];
  } catch {
    return [];
  }
}
export function hasWorkspaceUsers() {
  return accounts().length > 0;
}
const digest = (value: string) => createHash("sha256").update(value).digest();

export function authenticate(token: string): Identity | null {
  if (typeof token !== "string" || token.length < 32 || token.length > 512) return null;
  const key = digest(token);
  const user = accounts().find(u => timingSafeEqual(key, digest(u.token)));
  return user ? { userId: user.userId, canWrite: user.canWrite } : null;
}

export const SESSION_SECONDS = 8 * 3600;
function signature(payload: string, key: string) {
  return createHmac("sha256", key).update("regexile/session/" + payload).digest("base64url");
}
export function issueSession(token: string) {
  if (!authenticate(token)) return null;
  const payload = (Date.now() + SESSION_SECONDS * 1000) + "." + randomBytes(20).toString("hex");
  return payload + "." + signature(payload, token);
}
export function identifySession(cookie = ""): Identity | null {
  const match = /^(\d{13})\.([a-f0-9]{40})\.([\w-]{43})$/.exec(cookie);
  if (!match || Number(match[1]) <= Date.now()) return null;
  const payload = match[1] + "." + match[2];
  const user = accounts().find(u => timingSafeEqual(Buffer.from(signature(payload,u.token)), Buffer.from(match[3])));
  return user ? { userId:user.userId, canWrite:user.canWrite } : null;
}
