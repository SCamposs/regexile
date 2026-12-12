import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

if (existsSync(".env.local") || existsSync(".local/workspace-key.txt")) {
  console.error("Existing configuration preserved. See the README to configure another identity manually.");
  process.exitCode = 1;
} else {
  mkdirSync(".local",{recursive:true,mode:0o700});
  const token = randomBytes(32).toString("hex");
  const users = JSON.stringify([{userId:"local",token,canWrite:true}]);
  writeFileSync(".env.local", "REGEXILE_USERS='" + users + "'\nREGEXILE_MCP_TOKEN=" + token + "\n", {flag:"wx",mode:0o600});
  writeFileSync(".local/workspace-key.txt",token+"\n",{flag:"wx",mode:0o600});
  console.log("Local configuration created. Read .local/workspace-key.txt privately and restart the server.");
}
