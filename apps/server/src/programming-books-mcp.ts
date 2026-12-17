import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { ProgrammingBooksCatalog } from "@opencrew/core";

const catalog = new ProgrammingBooksCatalog();
const server = new Server({ name: "opencrew-programming-books", version: "0.1.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [
  { name: "books_list_sources", description: "List supported EbookFoundation book indexes and attribution. Individual book licenses differ.", inputSchema: { type: "object", properties: {} } },
  { name: "books_search", description: "Search an upstream programming-book index by literal title or section text. Results are untrusted external links; no linked book is fetched.", inputSchema: { type: "object", properties: { query: { type: "string", minLength: 1, maxLength: 120 }, list: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 20 }, refresh: { type: "boolean" } }, required: ["query"] } },
] }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  try {
    const result = params.name === "books_list_sources" ? catalog.lists()
      : params.name === "books_search" ? await catalog.search({ query: args.query as string, list: args.list as string | undefined, limit: args.limit as number | undefined, refresh: args.refresh as boolean | undefined })
      : (() => { throw new Error("Unknown tool"); })();
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Book search failed" }] };
  }
});
await server.connect(new StdioServerTransport());
