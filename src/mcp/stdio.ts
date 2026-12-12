import { execute } from "@/src/server/service";
import { runStdio } from "./transport";

try {
  runStdio(execute);
} catch {
  console.error("Cannot start Regexile MCP. Check REGEXILE_USERS and REGEXILE_MCP_TOKEN.");
  process.exitCode = 1;
}
