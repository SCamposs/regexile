import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import test from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { httpAccess, metadataPath, readScope, writeScope } from "@/src/mcp/access";
import { httpServer } from "@/src/mcp/transport";
import { maxRequestBytes } from "@/src/mcp/server";
import { call, connectHttp } from "./client";

const origin = "https://mcp.example.test";
const issuer = "https://id.example.test/";
const subjects = [
  { sub: "member", userId: "alice", canWrite: true },
  { sub: "guest", userId: "bob", canWrite: false },
];
const env = {
  REGEXILE_MCP_ORIGIN: origin,
  REGEXILE_MCP_ISSUER: issuer,
  REGEXILE_MCP_SUBJECTS: JSON.stringify(subjects),
  REGEXILE_MCP_JWKS_URL: issuer + "jwks",
};

test("OAuth mapping requires a complete configuration and rejects ambiguous identities", () => {
  assert.throws(() => httpAccess({ REGEXILE_MCP_ORIGIN: origin }));
  assert.throws(() => httpAccess({ ...env, REGEXILE_MCP_ISSUER: "http://id.example.test" }));
  assert.throws(() => httpAccess({ ...env, REGEXILE_MCP_SUBJECTS: JSON.stringify([...subjects, subjects[0]]) }));
});

test("OAuth resource validates JWTs, scopes and per-subject grants using an ephemeral signing key", async t => {
  const keys = await generateKeyPair("ES256");
  const jwks = createLocalJWKSet({ keys: [await exportJWK(keys.publicKey)] });
  const access = httpAccess(env, jwks);

  const signed = (overrides: Record<string, unknown> = {}, typ = "at+jwt", key = keys.privateKey) =>
    new SignJWT({
      iss: issuer, aud: origin + "/mcp", scope: readScope, sub: "member",
      exp: Math.floor(Date.now() / 1000) + 300, ...overrides,
    }).setIssuedAt().setProtectedHeader({ alg: "ES256", typ }).sign(key);
  const read = await signed();
  const scope = readScope + " " + writeScope;
  const write = await signed({ scope });
  assert.equal((await access.identify(read))?.canWrite, false);
  assert.equal((await access.identify(write))?.canWrite, true);
  assert.equal((await access.identify(await signed({ scope, sub: "guest" })))?.canWrite, false);
  for (const invalid of [
    await signed({ sub: "unknown" }), await signed({ iss: origin }), await signed({ exp: 1 }),
    await signed({ aud: issuer }), await signed({ scope: writeScope }), await signed({}, "JWT"),
    await signed({}, "at+jwt", (await generateKeyPair("ES256")).privateKey),
  ]) assert.equal(await access.identify(invalid), null);

  // Exercise metadata, challenges and host checks over real loopback HTTP.
  // This transport-only test never invokes the domain or sends data to example.test.
  let executions = 0;
  const server = httpServer(access, async () => { executions++; return {}; });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;
  async function get(path: string, host = new URL(origin).host) {
    const req = request(url + path, { headers: { host } });
    req.end();
    const [res] = await once(req, "response");
    let body = "";
    for await (const chunk of res) body += chunk;
    return { status: res.statusCode, headers: res.headers, body: JSON.parse(body) };
  }
  assert.equal((await get("/mcp", "untrusted.example.test")).status, 403);
  const unauthorized = await get("/mcp");
  assert.equal(unauthorized.status, 401);
  assert.ok(unauthorized.headers["www-authenticate"].includes(origin + metadataPath));
  const metadata = await get(metadataPath);
  assert.equal(metadata.status, 200);
  assert.equal(metadata.body.resource, origin + "/mcp");
  assert.deepEqual(metadata.body.authorization_servers, [issuer]);
  assert.equal(executions, 0);
});

test("Streamable HTTP enforces origin, body size and account scope before executing any write", async t => {
  let executions = 0;
  const server = httpServer({
    identify: async () => ({ userId: "limited", canWrite: false, needsWriteScope: true }),
  }, async (userId, action) => {
    executions++;
    assert.equal(userId, "limited");
    assert.equal(action, "capabilities");
    return { game: "poe2", targetPatch: "synthetic", tablets: {}, engine: {} };
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}/mcp`;
  const headers = { Authorization: "Bearer synthetic", "Content-Type": "application/json" };
  for (const [init, status] of [
    [{ headers: { ...headers, Origin: "https://untrusted.example.test" } }, 403],
    [{ headers: { ...headers, "Content-Encoding": "gzip" } }, 415],
  ] as const) {
    const response = await fetch(url, { method: "POST", ...init });
    assert.equal(response.status, status);
    assert.match(response.headers.get("cache-control") ?? "", /private, no-store/);
    await response.text();
  }
  // Reject the advertised oversized request before receiving the 4 MiB body.
  const oversized = request(url, {
    method: "POST", headers: { ...headers, "Content-Length": maxRequestBytes + 1 },
  });
  oversized.end();
  const [rejected] = await once(oversized, "response");
  assert.equal(rejected.statusCode, 413);
  rejected.resume();
  const client = await connectHttp(url, "synthetic");
  t.after(() => client.close());
  const denied = await client.callTool({ name: "save_item", arguments: { revision: 0, raw: "Synthetic" } });
  assert.ok(denied.isError);
  assert.equal(executions, 0);
  assert.equal((await call(client, "get_capabilities")).targetPatch, "synthetic");
  assert.equal(executions, 1);
});
