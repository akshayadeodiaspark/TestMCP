#!/usr/bin/env node
/**
 * Remote/HTTP entrypoint for the Tekweld ecommerce MCP server.
 *
 * This is what you deploy to a host like Render so the server has a public
 * HTTPS URL, which is required to register it as a custom connector in
 * Claude / Cowork (Cowork cannot reach local stdio servers - see README).
 *
 * Runs in "stateless" mode: each POST /mcp request gets a fresh MCP server +
 * transport instance, per the official MCP SDK stateless example. This is the
 * simplest correct setup for a public, sessionless tool-calling connector.
 */

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { createServer } from "./tools.js";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const allowedHosts = process.env.ALLOWED_HOSTS
  ? process.env.ALLOWED_HOSTS.split(",").map((h) => h.trim())
  : undefined;

const app = createMcpExpressApp({ host: HOST, allowedHosts });

// Simple health check for Render (and for manually confirming the deploy worked).
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", server: "tekweld-ecommerce-mcp" });
});

app.post("/mcp", async (req, res) => {
  const server = createServer();
  try {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // stateless mode
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
});

// Stateless mode doesn't support GET (server->client streaming) or DELETE
// (session termination) - respond per the MCP Streamable HTTP spec.
app.get("/mcp", (_req, res) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    })
  );
});

app.delete("/mcp", (_req, res) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    })
  );
});

app.listen(PORT, HOST, () => {
  console.log(`tekweld-ecommerce-mcp HTTP server listening on ${HOST}:${PORT}`);
  console.log(`MCP endpoint:   http://${HOST}:${PORT}/mcp`);
  console.log(`Health check:   http://${HOST}:${PORT}/health`);
});

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
