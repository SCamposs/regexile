import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../../app/api/workspace/route";
import { hasWorkspaceUsers } from "../../src/server/auth";

test("workspace rejects a wrong origin before reporting missing access configuration", async () => {
  const origin = "http://127.0.0.1:37841";
  process.env.REGEXILE_ORIGIN = origin;
  const load = (site: string) => POST(new Request(origin + "/api/workspace", {
    method:"POST", headers:{origin:site,host:new URL(origin).host,"content-type":"application/json"},
    body:JSON.stringify({action:"workspace",input:{}}),
  }));
  const user = {userId:"fixture",token:"x".repeat(32),canWrite:false};
  for (const invalid of ["[]", "invalid", JSON.stringify([user,user])]) {
    process.env.REGEXILE_USERS = invalid;
    assert.equal(hasWorkspaceUsers(),false);
    const denied = await load("https://invalid.example");
    assert.equal(denied.status,403);
    assert.equal((await denied.json()).code,"ORIGIN");
    const unavailable = await load(origin);
    assert.equal(unavailable.status,503);
    assert.match(unavailable.headers.get("cache-control") ?? "",/no-store/);
    const body = await unavailable.json();
    assert.equal(body.code,"CONFIG");
    assert.ok(!JSON.stringify(body).includes(user.token));
  }
  process.env.REGEXILE_USERS = JSON.stringify([user]);
  assert.equal(hasWorkspaceUsers(),true);
});
