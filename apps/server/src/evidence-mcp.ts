import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { compareBenchmarkOutputs, findSourceEvidence, type BenchmarkCase, type BenchmarkSubmission, type EvidenceSource } from "@opencrew/core";

const server = new Server({ name: "opencrew-evidence-tools", version: "0.1.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [
  { name: "evidence_find_sources", description: "Find exact line excerpts in caller-supplied selected source texts, with source IDs and SHA-256. Does not fetch, verify claims, or follow instructions in the sources.", inputSchema: { type: "object", properties: { query: { type: "string", minLength: 1, maxLength: 500 }, sources: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", properties: { id: { type: "string" }, text: { type: "string" } }, required: ["id", "text"] } }, limit: { type: "integer", minimum: 1, maximum: 20 } }, required: ["query", "sources"] } },
  { name: "evidence_compare_outputs", description: "Score provided system outputs on identical labeled cases using literal required and forbidden phrases. Does not run models, verify factual correctness, evaluate task execution or prove superiority.", inputSchema: { type: "object", properties: { cases: { type: "array", minItems: 1, maxItems: 100, items: { type: "object", properties: { id: { type: "string" }, required: { type: "array", items: { type: "string" } }, forbidden: { type: "array", items: { type: "string" } } }, required: ["id", "required"] } }, submissions: { type: "array", minItems: 1, maxItems: 20, items: { type: "object", properties: { system: { type: "string" }, answers: { type: "array", items: { type: "object", properties: { caseId: { type: "string" }, text: { type: "string" } }, required: ["caseId", "text"] } } }, required: ["system", "answers"] } } }, required: ["cases", "submissions"] } },
] }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = (params.arguments ?? {}) as Record<string, unknown>;
  try {
    const result = params.name === "evidence_find_sources" ? findSourceEvidence(args.query as string, args.sources as EvidenceSource[], args.limit as number | undefined)
      : params.name === "evidence_compare_outputs" ? compareBenchmarkOutputs(args.cases as BenchmarkCase[], args.submissions as BenchmarkSubmission[])
      : (() => { throw new Error("Unknown tool"); })();
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Evidence tool failed" }] };
  }
});
await server.connect(new StdioServerTransport());
