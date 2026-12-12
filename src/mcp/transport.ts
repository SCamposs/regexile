import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { authenticate } from "@/src/server/auth";
import { metadataPath, readScope, type Access } from "./access";
import { createServer, maxRequestBytes, type Execute } from "./server";

export function runStdio(execute: Execute) {
  const principal = authenticate(process.env.REGEXILE_MCP_TOKEN ?? "");
  if (!principal) throw new Error("Set REGEXILE_MCP_TOKEN to an authorized workspace token.");
  const transport = new StdioServerTransport(process.stdin, process.stdout, {
    maxBufferSize: maxRequestBytes,
  });
  return serveStdio(() => createServer(principal, execute), { transport, maxSubscriptions: 0 });
}

function reject(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, { "Content-Type": "application/json", Connection: "close" });
  res.end(JSON.stringify({ error: message }));
}

function validOrigin(req: IncomingMessage, origin?: string) {
  const hosts = origin
    ? [new URL(origin).host]
    : [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`];
  if (req.headersDistinct.host?.length !== 1 || !hosts.includes(req.headers.host ?? "")) return false;
  if (req.headers.origin === undefined) return true;
  return req.headersDistinct.origin?.length === 1 &&
    req.headers.origin === (origin ?? "http://" + req.headers.host);
}

async function handle(req: IncomingMessage, res: ServerResponse, access: Access, execute: Execute) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Vary", "Authorization");
  if (!validOrigin(req, access.origin)) return reject(res, 403, "Untrusted host or origin.");

  if (access.metadata && req.method === "GET" &&
    (req.url === metadataPath || req.url === "/.well-known/oauth-protected-resource")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(access.metadata));
    return;
  }
  if (req.url !== "/mcp") return reject(res, 404, "Use /mcp.");

  const token = req.headersDistinct.authorization?.length === 1 &&
    /^Bearer ([!-~]+)$/i.exec(req.headers.authorization ?? "")?.[1];
  const principal = token && await access.identify(token);
  if (!principal) {
    const challenge = access.origin
      ? `Bearer resource_metadata="${access.origin}${metadataPath}", scope="${readScope}"`
      : 'Bearer realm="regexile"';
    res.setHeader("WWW-Authenticate", challenge);
    return reject(res, 401, "A valid workspace credential is required.");
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reject(res, 405, "This stateless MCP endpoint accepts POST requests.");
  }
  if (req.headers["content-encoding"] || !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
    return reject(res, 415, "Send uncompressed application/json.");
  }

  // One authenticated principal per exchange, even for clients using the older
  // initialize handshake. No transport/session ID is ever used for identity.
  const handler = createMcpHandler(() => createServer(principal, execute, access.origin), {
    maxRequestBodySize: maxRequestBytes,
    maxSubscriptions: 0,
    logger: {},
  });
  const send = toNodeHandler({
    async fetch(request) {
      const response = await handler.fetch(request);
      // Override the SDK's SSE cache header as well as regular JSON responses.
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    },
  }, { maxRequestBodySize: maxRequestBytes });
  try {
    await send(req, res);
  } finally {
    await handler.close();
  }
}

export function httpServer(access: Access, execute: Execute) {
  const server = createHttpServer({
    headersTimeout: 10_000,
    requestTimeout: 20_000,
    keepAliveTimeout: 5_000,
    maxHeaderSize: 16_384,
  }, (req, res) => {
    void handle(req, res, access, execute).catch(() => {
      if (!res.headersSent) reject(res, 500, "Request failed.");
      else res.end();
    });
  });
  server.maxConnections = 32;
  return server;
}
