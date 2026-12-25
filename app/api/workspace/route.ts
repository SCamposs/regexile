import { cookies } from "next/headers";
import { z } from "zod";
import { hasWorkspaceUsers, identifySession, issueSession, SESSION_SECONDS } from "@/src/server/auth";
import { engineInfo } from "@/src/server/worker";
import { execute, writes } from "@/src/server/service";
import { ServiceError } from "@/src/server/contracts";

export const runtime = "nodejs";
const cookie = "regexile-session";
const limit = 4 * 1024 * 1024;
const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control":"private, no-store, max-age=0", "Vary":"Cookie, Origin", "X-Robots-Tag":"noindex" },
});

async function payload(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ServiceError("Missing JSON body.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new ServiceError("Import exceeds the 4 MiB request limit.", "TOO_LARGE", 413);
    }
    chunks.push(value);
  }
  try {
    return z.strictObject({action:z.string().max(64), input:z.unknown()}).parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch { throw new ServiceError("Use a valid JSON request."); }
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    const expected = process.env.REGEXILE_ORIGIN;
    if (!origin || (expected ? origin !== expected : !/^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin))
        || new URL(origin).host !== request.headers.get("host"))
      return reply({code:"ORIGIN",error:"Open the workspace at its configured address or ask the host to check the site origin."},403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? ""))
      return reply({error:"Expected JSON."},415);
    const { action,input } = await payload(request);
    if ((action === "workspace" || action === "login") && !hasWorkspaceUsers())
      return reply({code:"CONFIG",error:"Workspace access is not configured. Ask the host to set up workspace keys. For a local install, run npm run workspace:init and restart the server."},503);
    const jar = await cookies();
    const options = { httpOnly:true, sameSite:"strict" as const, secure:origin.startsWith("https:"), path:"/api/workspace" };
    if (action === "login") {
      const value = typeof input === "string" ? issueSession(input) : null;
      if (!value) return reply({error:"Invalid workspace key. Check the local setup or ask your host for access."},401);
      jar.set(cookie,value,{...options,maxAge:SESSION_SECONDS});
      return reply({unlocked:true,sessionId:value.split(".")[1]});
    }
    const session = jar.get(cookie)?.value;
    const user = identifySession(session);
    if (!user) return reply({error:"Unlock your private workspace to continue."},401);
    const sessionId = session!.split(".")[1];
    const provided = request.headers.get("x-regexile-session");
    if ((action !== "workspace" || provided) && provided !== sessionId)
      return reply({error:"This session changed in another tab. Unlock the workspace again."},401);
    if (action === "logout") {
      jar.set(cookie, "", {...options,maxAge:0});
      return reply({locked:true});
    }
    if (!user.canWrite && writes.has(action)) return reply({error:"This workspace key is read-only."},403);
    const result = await execute(user.userId,action,input,request.signal);
    if (action === "workspace") return reply({...result as object, sessionId, canWrite:user.canWrite, canCalculate:engineInfo().available});
    return reply(result);
  } catch(e) {
    if (e instanceof ServiceError) return reply({error:e.message, code:e.code},e.status);
    // Do not expose driver messages, credentials or paths to the browser.
    const code = e instanceof Error && "code" in e ? e.code : undefined;
    if (typeof code === "string" && ["SQLITE_BUSY", "ETIMEDOUT", "ECONNRESET", "EAI_AGAIN"].includes(code))
      return reply({code:"TEMPORARY",error:"Workspace temporarily unavailable. Try again shortly."},503);
    return reply({code:"HOST",error:"The workspace could not be opened. Ask the host to check storage and access settings."},503);
  }
}
