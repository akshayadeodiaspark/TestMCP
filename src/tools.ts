/**
 * Shared tool definitions for the Tekweld ecommerce MCP server.
 * Used by both the stdio entrypoint (index.ts, for local clients like Claude
 * Code / Claude Desktop) and the HTTP entrypoint (http.ts, for remote/Cowork
 * custom connectors).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export const BASE_URL = "https://ecommercetest.tekweld.com/api/v1";

interface Collection {
  id?: number | string;
  name?: string;
  company_id?: number | string;
  parent_id?: number | string;
  collection_url?: string;
  cover_image?: string;
  thumb_image?: string;
  trans_flag?: number | string;
  seq_no?: number | string;
  other_link_url?: string;
  login_required?: number | boolean;
  show_sub_collections?: number | boolean;
  sub_collections?: Collection[];
  [key: string]: unknown;
}

interface MegaMenuResponse {
  message?: string;
  data?: {
    collections?: Collection[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    throw new Error(
      `Request to ${url} failed with status ${res.status} ${res.statusText}: ${
        typeof parsed === "string" ? parsed : JSON.stringify(parsed)
      }`
    );
  }

  return parsed;
}

/** Flattens the nested collection tree into a simple list with a readable path. */
function flattenCollections(
  collections: Collection[] | undefined,
  parentPath: string[] = []
): Array<{
  id?: number | string;
  name?: string;
  path: string;
  link?: string;
  login_required: boolean;
  has_sub_collections: boolean;
}> {
  if (!collections || collections.length === 0) return [];

  const rows: Array<{
    id?: number | string;
    name?: string;
    path: string;
    link?: string;
    login_required: boolean;
    has_sub_collections: boolean;
  }> = [];

  for (const c of collections) {
    const path = [...parentPath, c.name ?? "(unnamed)"];
    rows.push({
      id: c.id,
      name: c.name,
      path: path.join(" > "),
      link: c.collection_url || c.other_link_url || undefined,
      login_required: Boolean(c.login_required),
      has_sub_collections: Boolean(
        c.show_sub_collections || (c.sub_collections && c.sub_collections.length > 0)
      ),
    });
    if (c.sub_collections && c.sub_collections.length > 0) {
      rows.push(...flattenCollections(c.sub_collections, path));
    }
  }

  return rows;
}

/** Registers all Tekweld ecommerce tools onto the given MCP server instance. */
export function registerTools(server: McpServer): void {
  server.registerTool(
    "get_mega_menu",
    {
      title: "Get mega menu",
      description:
        "Fetches the raw mega menu payload from the Tekweld ecommerce test API " +
        "(GET /home/get_mega_menu). Returns the full nested collections tree as-is.",
      inputSchema: {},
    },
    async () => {
      const data = await fetchJson(`${BASE_URL}/home/get_mega_menu`);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    }
  );

  server.registerTool(
    "list_menu_items",
    {
      title: "List mega menu items (flattened)",
      description:
        "Fetches the mega menu and returns a flattened, human-readable list of every " +
        "menu item with its hierarchy path (e.g. 'Men > Shirts > Casual'), link, and " +
        "whether it requires login or has sub-items. Easier to scan than the raw tree.",
      inputSchema: {},
    },
    async () => {
      const data = (await fetchJson(`${BASE_URL}/home/get_mega_menu`)) as MegaMenuResponse;
      const flattened = flattenCollections(data?.data?.collections);
      return {
        content: [{ type: "text", text: JSON.stringify(flattened, null, 2) }],
      };
    }
  );

  server.registerTool(
    "call_ecommerce_api",
    {
      title: "Call any Tekweld ecommerce API endpoint",
      description:
        "Generic passthrough tool for calling other endpoints under " +
        `${BASE_URL}. Use this to reach endpoints not covered by a dedicated tool. ` +
        "Provide a path relative to the base URL (e.g. '/home/get_banners'), an HTTP " +
        "method, and optional query params / JSON body / headers.",
      inputSchema: {
        path: z
          .string()
          .describe("Path relative to the base URL, e.g. '/home/get_mega_menu' or '/product/list'"),
        method: z
          .enum(["GET", "POST", "PUT", "DELETE", "PATCH"])
          .default("GET")
          .describe("HTTP method to use"),
        query: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
          .optional()
          .describe("Query string parameters to append to the URL"),
        body: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("JSON body to send (for POST/PUT/PATCH requests)"),
        headers: z
          .record(z.string(), z.string())
          .optional()
          .describe("Extra headers to send, e.g. an Authorization token"),
      },
    },
    async ({ path, method, query, body, headers }) => {
      const url = new URL(path.startsWith("/") ? path : `/${path}`, `${BASE_URL}/`);
      if (query) {
        for (const [key, value] of Object.entries(query)) {
          url.searchParams.set(key, String(value));
        }
      }

      const init: RequestInit = {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(headers ?? {}),
        },
      };
      if (body && method !== "GET") {
        init.body = JSON.stringify(body);
      }

      const data = await fetchJson(url.toString(), init);
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      };
    }
  );
}

/** Convenience factory for creating a fresh, fully-configured server instance. */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "tekweld-ecommerce-mcp",
    version: "1.0.0",
  });
  registerTools(server);
  return server;
}
