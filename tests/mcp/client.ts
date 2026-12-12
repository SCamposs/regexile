import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { z } from "zod";

export async function connectHttp(url: string, token: string) {
  const client = new Client({ name: "regexile-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  });
  try {
    await client.connect(transport);
    await client.listTools();
    return client;
  } catch (error) {
    await client.close();
    throw error;
  }
}

export async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(`${name}: ${JSON.stringify(result.content).slice(0, 256)}`);
  return z.object({
    schemaVersion: z.literal(1), game: z.literal("PoE2"), data: z.record(z.string(), z.unknown()),
  }).parse(result.structuredContent).data;
}
