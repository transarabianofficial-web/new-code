import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  appendDocxSections,
  assertLoopbackControlPlaneUrl,
  auditDashboardSpec,
  createDocxFile,
  createMultiTableXlsxFile,
  createPdfFile,
  createPptxFile,
  createXlsxFile,
  editXlsxCells,
  inspectPsdFile,
  readDocxFile,
  readPdfFile,
  readXlsxFile,
  reconcileDocumentTables,
  redactText,
  resolveAgentControlToken,
} from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_BROWSER_URL ?? process.env.OPENCREW_OFFICE_URL ?? "http://127.0.0.1:4777",
);
const envToken = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";
const ctx = {
  workspacePath: process.env.OPENCREW_WORKSPACE || process.cwd(),
  dataDir: process.env.OPENCREW_DATA_DIR || undefined,
};
let cachedToken: string | null = null;

async function resolveOfficeToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  cachedToken = await resolveAgentControlToken({ token: envToken, agentId, dataDir: process.env.OPENCREW_DATA_DIR });
  return cachedToken;
}

async function authorizeOfficeTool(name: string, args: Record<string, unknown>): Promise<void> {
  if (name === "office_audit_dashboard_spec") return;
  if (!agentId) throw new Error("An agent-scoped identity is required for Office file tools");
  const token = await resolveOfficeToken();
  const readsFile = new Set([
    "office_read_docx", "office_edit_docx", "office_read_xlsx", "office_edit_xlsx", "office_read_pdf",
    "office_reconcile_tables", "office_inspect_psd",
  ]).has(name);
  const sourceHint = [args.filePath, args.sourceFilePath, args.targetFilePath]
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join(",");
  const response = await fetch(`${baseUrl}/api/security/firewall/evaluate`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "x-opencrew-agent-id": agentId,
    },
    body: JSON.stringify({
      agentId,
      sessionId: `office:${agentId}:${process.pid}`,
      toolName: name,
      serverId: "mcp_local_office",
      arguments: args,
      ...(readsFile ? { taintSource: "file", sourceHint } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const decision = await response.json().catch(() => ({})) as { allowed?: unknown; action?: unknown; reason?: unknown };
  const executableAction = decision.action === "allow" || decision.action === "warn";
  if (!response.ok || decision.allowed !== true || !executableAction) {
    const reason = typeof decision.reason === "string" ? redactText(decision.reason) : `Security firewall denied Office tool (${response.status})`;
    throw new Error(reason);
  }
}

const TOOLS = [
  {
    name: "office_audit_dashboard_spec",
    description: "Audit supplied dashboard metric declarations and filter-to-card mappings. Advisory metadata checks only; does not query data, verify permissions, or connect to Metabase.",
    inputSchema: {
      type: "object",
      properties: {
        metrics: { type: "array", maxItems: 100, items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, source: { type: "string" }, formula: { type: "string" }, grain: { type: "string" }, unit: { type: "string" }, owner: { type: "string" }, kind: { type: "string", enum: ["count", "sum", "ratio", "other"] }, denominator: { type: "string" }, timezone: { type: "string" } }, required: ["id"] } },
        cards: { type: "array", maxItems: 100, items: { type: "object", properties: { id: { type: "string" }, metricId: { type: "string" } }, required: ["id"] } },
        filters: { type: "array", maxItems: 100, items: { type: "object", properties: { id: { type: "string" }, expectedCardIds: { type: "array", maxItems: 100, items: { type: "string" } }, connections: { type: "array", maxItems: 100, items: { type: "object", properties: { cardId: { type: "string" }, field: { type: "string" } }, required: ["cardId"] } } }, required: ["id", "expectedCardIds", "connections"] } },
      },
      required: ["metrics", "cards", "filters"],
    },
  },
  {
    name: "office_create_docx",
    description: "Create a new local Microsoft Word (.docx) file with headings, paragraphs, bullets, and tables. Existing paths are never overwritten; choose a new name.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        title: { type: "string" },
        subtitle: { type: "string" },
        sections: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "title", "sections"],
    },
  },
  {
    name: "office_read_docx",
    description: "Extract plain text & word count from an existing local Microsoft Word (.docx) file.",
    inputSchema: {
      type: "object",
      properties: { filePath: { type: "string" } },
      required: ["filePath"],
    },
  },
  {
    name: "office_edit_docx",
    description: "Create a new Word document with extracted plain text from the source and appended sections. The original is not modified. Original formatting, images, tables, and other non-text content may be lost in the new document; review it before use. Existing output paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Source document; it will not be modified." },
        outputFilePath: { type: "string", description: "New output path (default: source name plus .appended.docx). Must not already exist." },
        sections: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "sections"],
    },
  },
  {
    name: "office_create_xlsx",
    description:
      "Create a new Microsoft Excel (.xlsx) workbook with single or stacked multi-table sections, live Excel formulas, row highlights, and formatting. Existing paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        sheets: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "sheets"],
    },
  },
  {
    name: "office_create_multi_table_xlsx",
    description:
      "Create a new multi-table Excel (.xlsx) worksheet with section title banners, per-table headers, row highlights, and totals. Existing paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        sheetName: { type: "string" },
        sections: { type: "array", items: { type: "object" } },
        extraSheets: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "sections"],
    },
  },
  {
    name: "office_read_xlsx",
    description: "Read sheets, row counts, and cell values/formulas from an existing local Excel (.xlsx) workbook.",
    inputSchema: {
      type: "object",
      properties: { filePath: { type: "string" } },
      required: ["filePath"],
    },
  },
  {
    name: "office_edit_xlsx",
    description: "Create a new edited Excel (.xlsx) workbook by changing cells, formulas, number formats, or appending rows. The source remains unchanged; unsupported workbook features may be lost and formulas are not recalculated. Existing output paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Source workbook; it will not be modified." },
        outputFilePath: { type: "string", description: "New output path (default: source name plus .edited.xlsx). Must not already exist." },
        sheetName: { type: "string" },
        edits: { type: "array", items: { type: "object" } },
        appendRows: { type: "array", items: { type: "array" } },
      },
      required: ["filePath", "edits"],
    },
  },
  {
    name: "office_read_pdf",
    description:
      "Extract text, row/column structure, stacked multi-table sections, row highlight colors, and scanned-page previews from any local PDF (.pdf) file.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        maxPages: { type: "number" },
        renderScannedPages: { type: "boolean" },
      },
      required: ["filePath"],
    },
  },
  {
    name: "office_reconcile_tables",
    description:
      "Cross-reference two PDF/Excel/CSV files by primary key + normalized/fuzzy name fallback, insert matched columns next to a target column across every table, preserve highlights & totals, and emit Reference + Audit & Discrepancies sheets into a verified .xlsx workbook.",
    inputSchema: {
      type: "object",
      properties: {
        sourceFilePath: { type: "string" },
        targetFilePath: { type: "string" },
        outputXlsxPath: { type: "string" },
        keyColumns: { type: "array", items: { type: "string" } },
        nameColumn: { type: "string" },
        insertColumns: { type: "array", items: { type: "string" } },
        insertAfterColumn: { type: "string" },
        fuzzyNameMaxDistance: { type: "number" },
        targetSheetName: { type: "string" },
      },
      required: ["sourceFilePath", "targetFilePath", "outputXlsxPath", "insertColumns"],
    },
  },
  {
    name: "office_create_pptx",
    description: "Create a new local Microsoft PowerPoint (.pptx) presentation. Existing paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        title: { type: "string" },
        slides: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "title", "slides"],
    },
  },
  {
    name: "office_create_pdf",
    description: "Create a new local multi-page PDF document. Existing paths are not overwritten.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string" },
        title: { type: "string" },
        pages: { type: "array", items: { type: "object" } },
      },
      required: ["filePath", "title", "pages"],
    },
  },
  {
    name: "office_inspect_psd",
    description: "Inspect layers, text nodes, blend modes, and dimensions of a local Adobe Photoshop (.psd) file.",
    inputSchema: {
      type: "object",
      properties: { filePath: { type: "string" } },
      required: ["filePath"],
    },
  },
];

const server = new Server(
  { name: "opencrew-office-studio", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const a = (args ?? {}) as Record<string, any>;
  await authorizeOfficeTool(name, a);
  let result: unknown;
  switch (name) {
    case "office_audit_dashboard_spec":
      result = auditDashboardSpec(a);
      break;
    case "office_create_docx":
      result = await createDocxFile({ ...a, ctx } as any);
      break;
    case "office_read_docx":
      result = await readDocxFile(String(a.filePath), ctx);
      break;
    case "office_edit_docx":
      result = await appendDocxSections({ ...a, ctx } as any);
      break;
    case "office_create_xlsx":
      result = await createXlsxFile({ ...a, ctx } as any);
      break;
    case "office_create_multi_table_xlsx":
      result = await createMultiTableXlsxFile({ ...a, ctx } as any);
      break;
    case "office_read_xlsx":
      result = await readXlsxFile(String(a.filePath), ctx);
      break;
    case "office_edit_xlsx":
      result = await editXlsxCells({ ...a, ctx } as any);
      break;
    case "office_read_pdf":
      result = await readPdfFile(String(a.filePath), {
        maxPages: typeof a.maxPages === "number" ? a.maxPages : undefined,
        renderScannedPages: typeof a.renderScannedPages === "boolean" ? a.renderScannedPages : undefined,
        ctx,
      });
      break;
    case "office_reconcile_tables":
      result = await reconcileDocumentTables({ ...(a as any), ctx });
      break;
    case "office_create_pptx":
      result = await createPptxFile({ ...a, ctx } as any);
      break;
    case "office_create_pdf":
      result = await createPdfFile({ ...a, ctx } as any);
      break;
    case "office_inspect_psd":
      result = await inspectPsdFile(String(a.filePath), ctx);
      break;
    default:
      throw new Error(`Unknown office tool: ${name}`);
  }
  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
  };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
