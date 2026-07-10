#!/usr/bin/env node
/**
 * stdio entrypoint for local MCP clients (Claude Code, Claude Desktop, VS Code).
 * For a remote/HTTP entrypoint (for Cowork custom connectors, hosted on Render, etc.)
 * see src/http.ts instead.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./tools.js";

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("tekweld-ecommerce-mcp server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error starting server:", err);
  process.exit(1);
});
