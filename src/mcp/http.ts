import { execute } from "@/src/server/service";
import { httpAccess } from "./access";
import { httpServer } from "./transport";

try {
  const port = Number(process.env.REGEXILE_MCP_PORT || 3333);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid port.");
  const server = httpServer(httpAccess(process.env), execute);
  server.once("error", () => {
    console.error("Could not bind the Regexile MCP port. Check REGEXILE_MCP_PORT.");
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    const address = server.address();
    if (address && typeof address === "object") {
      console.error(`Regexile MCP listening on http://127.0.0.1:${address.port}/mcp`);
    }
  });
} catch {
  console.error("Cannot start Regexile MCP. Check the HTTP port and OAuth resource configuration.");
  process.exitCode = 1;
}
