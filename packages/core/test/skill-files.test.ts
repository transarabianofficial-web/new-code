import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  AgentRuntime,
  Store,
  listLibraryFiles,
  parseSkillFromUploadedFile,
  serializeSkillExport,
  extractPdfText,
} from "../src/index.js";

test("parseSkillFromUploadedFile handles .md, .txt, .pdf (including FlateDecode), .json, and .yaml", () => {
  // 1. Markdown with frontmatter
  const mdBuf = Buffer.from(
    `---\nname: GraphQL Guard\ndescription: Audits GraphQL resolvers for auth leaks\ncategory: security\ntags: [graphql, auth, audit]\n---\n# GraphQL Guard\n\nVerify field-level authorization on every mutation.\n`,
    "utf8",
  );
  const mdSkill = parseSkillFromUploadedFile({ filename: "graphql-guard.md", buf: mdBuf });
  assert.equal(mdSkill.name, "GraphQL Guard");
  assert.equal(mdSkill.description, "Audits GraphQL resolvers for auth leaks");
  assert.equal(mdSkill.category, "security");
  assert.deepEqual(mdSkill.tags, ["graphql", "auth", "audit", "md"]);
  assert.equal(mdSkill.sourceFormat, "md");
  assert.match(mdSkill.instructions, /Verify field-level authorization/);

  // 2. Plain text
  const txtBuf = Buffer.from(
    `Release Checklist\n\nRun typecheck, build bundles, and confirm clean git status before tagging.\n`,
    "utf8",
  );
  const txtSkill = parseSkillFromUploadedFile({ filename: "release-checklist.txt", buf: txtBuf });
  assert.equal(txtSkill.name, "Release Checklist");
  assert.equal(txtSkill.sourceFormat, "txt");
  assert.match(txtSkill.instructions, /Run typecheck/);

  // 3. Export PDF + re-parse uncompressed PDF + FlateDecode PDF
  const pdfExport = serializeSkillExport(mdSkill, "pdf");
  assert.equal(pdfExport.mime, "application/pdf");
  assert.ok(pdfExport.content.toString("latin1").startsWith("%PDF-1.4"));
  const reImportedPdf = parseSkillFromUploadedFile({
    filename: pdfExport.filename,
    mime: pdfExport.mime,
    buf: pdfExport.content,
  });
  assert.equal(reImportedPdf.sourceFormat, "pdf");
  assert.match(reImportedPdf.instructions, /GraphQL Guard/);
  assert.match(reImportedPdf.instructions, /Verify field-level authorization/);

  // FlateDecode stream test
  const compressedStream = deflateSync(Buffer.from("BT /F1 12 Tf 72 720 Td (Compressed Skill Note) Tj ET", "latin1"));
  const flatePdf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj<< /Length " + compressedStream.length + " /Filter /FlateDecode >>stream\n", "latin1"),
    compressedStream,
    Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
  ]);
  const extractedFlate = extractPdfText(flatePdf);
  assert.match(extractedFlate, /Compressed Skill Note/);

  // 4. JSON & YAML
  const jsonExport = serializeSkillExport(mdSkill, "json");
  const jsonSkill = parseSkillFromUploadedFile({ filename: "skill.json", buf: jsonExport.content });
  assert.equal(jsonSkill.name, "GraphQL Guard");
  assert.equal(jsonSkill.sourceFormat, "json");

  const yamlBuf = Buffer.from(
    `name: YAML Automator\ndescription: Scheduled digest runner\ncategory: automation\ntags: [cron, digest]\ninstructions: Collect daily highlights and post digest.\n`,
    "utf8",
  );
  const yamlSkill = parseSkillFromUploadedFile({ filename: "automator.yaml", buf: yamlBuf });
  assert.equal(yamlSkill.name, "YAML Automator");
  assert.equal(yamlSkill.category, "automation");
  assert.equal(yamlSkill.sourceFormat, "yaml");
  assert.match(yamlSkill.instructions, /Collect daily highlights/);

  const mediaSkill = parseSkillFromUploadedFile({
    filename: "video-editing.md",
    buf: Buffer.from("---\nname: Video Editing\ncategory: media\n---\nPlan a frame-accurate edit and verify the rendered export.\n", "utf8"),
  });
  assert.equal(mediaSkill.category, "media", "media is preserved when importing a skill's YAML frontmatter");
});

test("attached skill files sync to teammate workspaces and Composio is unpinned to More views", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-skill-files-"));
  const previousDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = join(dir, "data");
  try {
    // Seed a legacy v3 store with composio pinned to confirm catalogRevision 4 unpins it
    const dbPath = join(dir, "db.json");
    const legacy = new Store(join(dir, "seed.json"));
    await legacy.ready;
    const baseSnap = legacy.snapshotBase();
    writeFileSync(
      dbPath,
      JSON.stringify({
        ...baseSnap,
        meta: { ...baseSnap.meta, catalogRevision: 3 },
        settings: {
          ...baseSnap.settings,
          pinnedNavItems: ["workflows", "threads", "composio", "usage", "library", "browser"],
        },
      }),
    );

    const store = new Store(dbPath);
    await store.ready;
    assert.ok(!store.settings.pinnedNavItems.includes("composio"), "composio moved out of pinnedNavItems");
    assert.ok(store.settings.pinnedNavItems.includes("skills"), "skills remains pinned");

    const sourceFile = join(dir, "data", "skill-files", "qa-guide.txt");
    mkdirSync(join(dir, "data", "skill-files"), { recursive: true });
    writeFileSync(sourceFile, "QA Guide\n\nAlways verify unit tests and visual layout.");
    const skill = parseSkillFromUploadedFile({
      filename: "qa-guide.txt",
      buf: readFileSync(sourceFile),
    });
    skill.files = [
      {
        id: "sfile_test1",
        name: "qa-guide.txt",
        format: "txt",
        mime: "text/plain",
        size: 52,
        url: "/api/skills/files/sfile_test1_qa-guide.txt",
        path: sourceFile,
        addedAt: new Date().toISOString(),
      },
    ];
    store.upsertSkill(skill);

    const agent = store.upsertAgent({
      id: "agent_test",
      name: "QA Tester",
      role: "QA",
      avatar: "/avatars/scout.png",
      color: "#6366f1",
      provider: "opencode",
      providerMode: "any",
      model: "opencode/big-pickle",
      workspacePath: join(dir, "ws-qa"),
      instructionFile: "AGENTS.md",
      instructions: "Verify quality",
      extraArgs: [],
      env: {},
      autoApprove: true,
      pinned: false,
      skills: [skill.id],
      specializedTasks: [],
      mcpServers: [],
      status: "idle",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const runtime = new AgentRuntime(store);
    await runtime.ensureWorkspace(agent);

    const syncedCopy = join(agent.workspacePath, "skill-files", "qa-guide", "qa-guide.txt");
    assert.ok(existsSync(syncedCopy), "skill attachment copied into agent workspace skill-files/");
    assert.match(readFileSync(syncedCopy, "utf8"), /Always verify unit tests and visual layout\./);

    const agentsMd = readFileSync(join(agent.workspacePath, "AGENTS.md"), "utf8");
    assert.match(agentsMd, /\.\/skill-files\/qa-guide\/.*qa-guide\.txt/);

    const libListing = await listLibraryFiles(store, runtime);
    assert.ok(!libListing.files.some((f) => f.path.includes("skill-files")), "skill-files directory excluded from Library");
  } finally {
    if (previousDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = previousDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
