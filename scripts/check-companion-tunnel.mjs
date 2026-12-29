import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const linux = process.platform === "linux";
const bundle = resolve(process.argv[2] ?? (linux ? "build/companion-linux" : "build/companion-remote-preview"));
const suffix = linux ? "" : ".exe";
const runtime = join(bundle, "tunnel", "tunnel-client-runtime" + suffix);
const relay = join(bundle, "tunnel", "remote-stdio" + suffix);
const key = "sk-regexile-synthetic-loopback-credential";
const id = "c2b94db0-1385-428e-a4ba-c40a6b25372d";
const build = resolve("build");
await mkdir(build, { recursive: true });
const folder = await mkdtemp(join(build, "tunnel-test-"));
const fixture = join(folder, "fixture with spaces.cjs");
const env = {
  SystemRoot: process.env.SystemRoot,
  TEMP: folder,
  LOCALAPPDATA: folder,
  CONTROL_PLANE_API_KEY: key,
};

let target;
let child;
let forwarded = 0;
let authorized = false;
let rejectCredential = false;
let output = "";
try {
  await writeFile(fixture, `
    const deadline = setTimeout(() => process.exit(), 2000);
    process.stdin.once("data", packet => {
      clearTimeout(deadline);
      console.log(JSON.stringify({
        args: process.argv.slice(2),
        key: Boolean(process.env.CONTROL_PLANE_API_KEY),
        data: process.env.LOCALAPPDATA,
        packet: String(packet),
      }));
    });
  `);
  const relayed = spawnSync(relay, [process.execPath, fixture, id], {
    env, input: "fixture packet", encoding: "utf8", windowsHide: true, timeout: 6000,
  });
  assert.equal(relayed.status, 0);
  assert.deepEqual(JSON.parse(relayed.stdout), {
    args: ["--remote", id], key: false, data: folder, packet: "fixture packet",
  });

  const version = spawnSync(runtime, ["--version"], { encoding: "utf8", windowsHide: true });
  assert.equal(version.status, 0);
  assert.match(version.stdout, /^0\.0\.23 .* flavor=runtime/);
  target = createServer((request, response) => {
    forwarded++;
    authorized = request.headers.authorization === `Bearer ${key}`;
    request.resume();
    response.writeHead(rejectCredential ? 401 : 200, { "Content-Type": "application/json" });
    response.end(JSON.stringify(rejectCredential
      ? { error: { code: "invalid_api_key", message: "Synthetic rejection" } }
      : { commands: [] }));
  }).listen(0, "127.0.0.1");
  await once(target, "listening");
  const urlFile = join(folder, "health.url");
  const profile = join(folder, "tunnel.yaml");
  await writeFile(profile, JSON.stringify({
    config_version: 1,
    control_plane: {
      base_url: `http://127.0.0.1:${target.address().port}`,
      tunnel_id: "tunnel_demo_00000000000000000000000000000000",
      api_key: "env:CONTROL_PLANE_API_KEY",
    },
    health: { listen_addr: "127.0.0.1:0", url_file: urlFile },
    log: { level: "warn", format: "json" },
    mcp: { commands: [{ channel: "main",
      command: [...[relay, process.execPath, fixture].map(path => `"${path.replaceAll("\\", "/")}"`), id].join(" "),
    }] },
  }));
  child = spawn(runtime, ["run", "--profile-file", profile, "--control-plane.poll-channel", "main",
    "--control-plane.exit-on-required-upgrade"], { env, cwd: folder, windowsHide: true });
  child.on("error", error => { output += error.message; });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", chunk => { output = (output + chunk).slice(-5000); });
  }
  const deadline = Date.now() + 12_000;
  let health;
  while (Date.now() < deadline && child.exitCode === null) {
    const address = await readFile(urlFile, "utf8").catch(() => "");
    if (forwarded && address) {
      assert.match(address.trim(), /^http:\/\/127\.0\.0\.1:\d+\/?$/);
      const response = await fetch(new URL("/health?details=true", address.trim()), {
        redirect: "error", signal: AbortSignal.timeout(1500),
      });
      health = await response.json();
      if (!rejectCredential) {
        const metrics = await fetch(new URL("/metrics", address.trim()), {
          redirect: "error", signal: AbortSignal.timeout(1500),
        }).then(response => response.text());
        if (/^commands_poll_last_successful_timestamp_seconds(?:\{[^\r\n]*\})?\s+[0-9]/m.test(metrics)) rejectCredential = true;
      } else if (health.components["control-plane"].status === "degraded") break;
    }
    await delay(100);
  }
  assert.ok(forwarded && authorized && health, `The official runtime did not reach the loopback fixture. ${output.replaceAll(key, "[redacted]")}`);
  assert.equal(health.schema_version, 1);
  assert.ok(rejectCredential, "The successful fixture poll emits the metric used by the Companion");
  assert.equal(health.components["control-plane"].status, "degraded");
  assert.equal(health.components["control-plane"].details.http_status, 401);
  assert.ok(!JSON.stringify(health).includes(key) && !output.includes(key), "The synthetic key is absent from health and logs");
  console.log(process.platform, "runtime loopback, successful polling, HTTP 401 and protected stdio relay validated.");
} finally {
  if (child && child.exitCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  if (target) await new Promise(resolve => target.close(resolve));
  await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}
