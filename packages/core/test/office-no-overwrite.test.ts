import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import { createDocxFile, createXlsxFile, createPptxFile, createPdfFile, appendDocxSections, readDocxFile, editXlsxCells, readXlsxFile } from "../src/office-studio";

async function allowOfficeMcpCalls(): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer(async (req, res) => {
    for await (const _chunk of req) { /* Consume the request body before replying. */ }
    if (req.url !== "/api/security/firewall/evaluate" || req.method !== "POST") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ allowed: true, action: "allow", reason: "test allow" }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Failed to bind Office firewall test server");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

function officeMcpEnv(dir: string, url: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH ?? "",
    OPENCREW_WORKSPACE: dir,
    OPENCREW_DATA_DIR: dir,
    OPENCREW_BROWSER_URL: url,
    OPENCREW_AGENT_ID: "agent_office_test",
    OPENCREW_BROWSER_TOKEN: "",
  };
}

test("Office create operations never overwrite existing files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "office-no-overwrite-"));
  const ctx = { workspacePath: dir };
  const cases = [
    { path: "report.docx", create: () => createDocxFile({ filePath: "report.docx", title: "Report", sections: [], ctx }) },
    { path: "report.xlsx", create: () => createXlsxFile({ filePath: "report.xlsx", sheets: [{ name: "Sheet", headers: ["A"], rows: [[1]] }], ctx }) },
    { path: "report.pptx", create: () => createPptxFile({ filePath: "report.pptx", title: "Report", slides: [{ title: "Slide" }], ctx }) },
    { path: "report.pdf", create: () => createPdfFile({ filePath: "report.pdf", title: "Report", pages: [{ body: "Hello" }], ctx }) },
  ];
  for (const item of cases) {
    const target = join(dir, item.path);
    await writeFile(target, "existing user data");
    await assert.rejects(item.create, /Output already exists/);
    assert.equal(await readFile(target, "utf8"), "existing user data");
  }
});

test("concurrent create requests cannot replace each other's output", async () => {
  const dir = await mkdtemp(join(tmpdir(), "office-race-"));
  const create = (title: string) => createPdfFile({ filePath: "shared.pdf", title, pages: [{ body: title }], ctx: { workspacePath: dir } });
  const results = await Promise.allSettled([create("First"), create("Second")]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
  assert.equal((await readFile(join(dir, "shared.pdf"))).subarray(0, 4).toString(), "%PDF");
});

test("creating through an existing symlink does not replace its target", async () => {
  const dir = await mkdtemp(join(tmpdir(), "office-symlink-"));
  await writeFile(join(dir, "original.pdf"), "original");
  await symlink(join(dir, "original.pdf"), join(dir, "alias.pdf"));
  await assert.rejects(() => createPdfFile({ filePath: "alias.pdf", title: "Test", pages: [], ctx: { workspacePath: dir } }), /Output already exists/);
  assert.equal(await readFile(join(dir, "original.pdf"), "utf8"), "original");
});

test("Office MCP rejects a create request targeting an existing file", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const dir = await mkdtemp(join(tmpdir(), "office-mcp-no-overwrite-"));
  const target = join(dir, "important.pdf");
  await writeFile(target, "keep this original");
  const auth = await allowOfficeMcpCalls();
  const client = new Client({ name: "office-overwrite-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(process.cwd(), "apps/server/src/office-mcp.ts")], cwd: process.cwd(), env: officeMcpEnv(dir, auth.url) });
  try {
    await client.connect(transport);
    let rejected = false;
    try {
      const result = await client.callTool({ name: "office_create_pdf", arguments: { filePath: "important.pdf", title: "New", pages: [{ body: "New" }] } });
      rejected = result.isError === true;
    } catch (error) {
      rejected = /Output already exists/.test(String(error));
    }
    assert.equal(rejected, true);
    assert.equal(await readFile(target, "utf8"), "keep this original");
  } finally { await client.close(); await auth.close(); }
});


test("Word append creates a clearly labeled reconstructed copy without changing the original", async () => {
  const dir = await mkdtemp(join(tmpdir(), "office-word-append-"));
  const ctx = { workspacePath: dir };
  const original = join(dir, "source.docx");
  await createDocxFile({ filePath: original, title: "Original", sections: [{ heading: "Section", paragraphs: ["Keep this text"], table: { headers: ["A"], rows: [["B"]] } }], ctx });
  const before = await readFile(original);
  const result = await appendDocxSections({ filePath: original, sections: [{ heading: "Added", paragraphs: ["New details"] }], ctx });
  assert.equal(result.path, join(dir, "source.appended.docx"));
  assert.equal(result.originalPath, original);
  assert.match(result.warning, /formatting, images, tables/);
  assert.deepEqual(await readFile(original), before);
  assert.match((await readDocxFile(result.path, ctx)).text, /New details/);
  await assert.rejects(() => appendDocxSections({ filePath: original, sections: [], ctx }), /Output already exists/);
  await assert.rejects(() => appendDocxSections({ filePath: original, outputFilePath: original, sections: [], ctx }), /Output already exists/);
  assert.deepEqual(await readFile(original), before);
});

test("Word MCP reports reconstructed output and retains source", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const dir = await mkdtemp(join(tmpdir(), "office-mcp-append-"));
  const original = join(dir, "brief.docx");
  await createDocxFile({ filePath: original, title: "Brief", sections: [{ paragraphs: ["Original text"] }], ctx: { workspacePath: dir } });
  const before = await readFile(original);
  const auth = await allowOfficeMcpCalls();
  const client = new Client({ name: "office-append-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(process.cwd(), "apps/server/src/office-mcp.ts")], cwd: process.cwd(), env: officeMcpEnv(dir, auth.url) });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name: "office_edit_docx", arguments: { filePath: "brief.docx", sections: [{ paragraphs: ["Extra"] }] } });
    assert.notEqual(result.isError, true);
    const data = JSON.parse((result.content as Array<{ text: string }>)[0]!.text);
    assert.equal(data.path, join(dir, "brief.appended.docx"));
    assert.match(data.warning, /original was not modified/i);
    assert.deepEqual(await readFile(original), before);
  } finally { await client.close(); await auth.close(); }
});


test("spreadsheet edits produce a separate workbook and preserve the source bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "office-xlsx-copy-"));
  const ctx = { workspacePath: dir };
  const source = join(dir, "budget.xlsx");
  await createXlsxFile({ filePath: source, sheets: [{ name: "Budget", headers: ["Amount"], rows: [[10]] }], ctx });
  const before = await readFile(source);
  const result = await editXlsxCells({ filePath: source, sheetName: "Budget", edits: [{ cell: "A2", value: 50 }], appendRows: [[90]], ctx });
  assert.equal(result.path, join(dir, "budget.edited.xlsx"));
  assert.equal(result.originalPath, source);
  assert.equal(result.editsApplied, 2);
  assert.match(result.warning, /formulas are not recalculated/);
  assert.deepEqual(await readFile(source), before);
  assert.equal((await readXlsxFile(source, ctx)).sheets[0]?.previewRows[1]?.[0], 10);
  const modified = await readXlsxFile(result.path, ctx);
  assert.equal(modified.sheets[0]?.previewRows[1]?.[0], 50);
  assert.equal(modified.sheets[0]?.previewRows[2]?.[0], 90);
  await assert.rejects(() => editXlsxCells({ filePath: source, edits: [], ctx }), /Output already exists/);
  await assert.rejects(() => editXlsxCells({ filePath: source, outputFilePath: source, edits: [{ cell: "A2", value: 999 }], ctx }), /Output already exists/);
  await assert.rejects(() => editXlsxCells({ filePath: source, sheetName: "Wrong sheet", outputFilePath: "wrong.xlsx", edits: [], ctx }), /Worksheet not found/);
  assert.deepEqual(await readFile(source), before);
});

test("Excel MCP returns the new path and preserves the source workbook", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const dir = await mkdtemp(join(tmpdir(), "office-mcp-xlsx-"));
  const source = join(dir, "book.xlsx");
  await createXlsxFile({ filePath: source, sheets: [{ name: "Data", headers: ["Total"], rows: [[5]] }], ctx: { workspacePath: dir } });
  const before = await readFile(source);
  const auth = await allowOfficeMcpCalls();
  const client = new Client({ name: "office-xlsx-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(process.cwd(), "apps/server/src/office-mcp.ts")], cwd: process.cwd(), env: officeMcpEnv(dir, auth.url) });
  try {
    await client.connect(transport);
    const result = await client.callTool({ name: "office_edit_xlsx", arguments: { filePath: "book.xlsx", sheetName: "Data", edits: [{ cell: "A2", value: 8 }] } });
    assert.notEqual(result.isError, true);
    const data = JSON.parse((result.content as Array<{ text: string }>)[0]!.text);
    assert.equal(data.path, join(dir, "book.edited.xlsx"));
    assert.match(data.warning, /original was not modified/i);
    assert.deepEqual(await readFile(source), before);
    assert.equal((await readXlsxFile(data.path, { workspacePath: dir })).sheets[0]?.previewRows[1]?.[0], 8);
  } finally { await client.close(); await auth.close(); }
});
