import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import {
  AgentRuntime,
  buildLocalOssNeuralVectorPipeline,
  buildRecraftAndComfyWorkflow,
  composeFreeformVectorSvg,
  CRAFT_ANYTHING_DESIGN_SCALE,
  craftLogoSuite,
  craftVectorIllustration,
  decodePngBuffer,
  DESIGN_APPROVED_KNOWLEDGE_HOSTS,
  generateIllustratorExtendScript,
  refineSvgLayers,
  Store,
  TeamOrchestrator,
  VECTOR_ART_STYLES,
  VECTOR_STUDIO_MCP_ID,
  vectorizeRasterToSvg,
  vectorStudioMcpConfig,
  verifyVectorCraftParity,
  writeGeminiSettings,
  writeQwenSettings,
} from "../src/index.js";

function makeSyntheticPng(width: number, height: number, pixelFn: (x: number, y: number) => [number, number, number, number]): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const typeBuf = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // None filter
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const off = y * stride + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = a;
    }
  }

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

test("Pure-TS PNG decoder & VTracer-style stacked Bezier vectorizer traces clean multi-color SVGs", () => {
  const png = makeSyntheticPng(32, 32, (x, y) => {
    // Cream backdrop + indigo circle + isolated 1px coral speckle
    const dist = Math.hypot(x - 16, y - 16);
    if (dist <= 9) return [79, 70, 229, 255]; // #4f46e5
    if (x === 3 && y === 3) return [244, 63, 94, 255]; // tiny speckle removed by filterSpeckle=2
    return [251, 248, 241, 255];
  });

  const decoded = decodePngBuffer(png);
  assert.equal(decoded.width, 32);
  assert.equal(decoded.height, 32);

  const traced = vectorizeRasterToSvg(
    { pngBuffer: png },
    { preset: "logo", filterSpeckle: 2, hierarchical: "stacked", cornerThresholdDeg: 60 },
  );
  assert.equal(traced.width, 32);
  assert.equal(traced.height, 32);
  assert.ok(traced.specklesFiltered >= 1, "1px noise speckle absorbed");
  assert.ok(traced.layerCount >= 2);
  assert.ok(traced.svg.includes("C"), "smooth Cubic Bezier curve fitting emitted");
  assert.ok(traced.svg.includes("data-color-layer="));
  const check = verifyVectorCraftParity(traced.svg);
  assert.equal(check.verdict, "PASS");
  assert.equal(check.score, 100);
});

test("All 14 Vector Illustration styles, articulated characters/scenes/icon-grids, freeform composer, OSS pipelines & 6 Logo archetypes work", () => {
  assert.equal(VECTOR_ART_STYLES.length, 14);
  for (const style of VECTOR_ART_STYLES) {
    const ill = craftVectorIllustration({
      prompt: `Vector art in ${style.name}`,
      styleId: style.id,
      aspectRatio: "16:9",
    });
    assert.equal(ill.style.id, style.id);
    assert.equal(ill.dimensions.width, 960);
    assert.equal(ill.dimensions.height, 540);
    assert.ok(ill.layers.includes("layer-backdrop") && ill.layers.includes("layer-subject"));
    assert.equal(ill.parity.verdict, "PASS", `${style.id} passes parity`);
  }

  // Articulated character, multi-character windowsill, and 12-icon grid scenes
  const foxAst = craftVectorIllustration({
    prompt: "Hand-drawn fox astronaut holding coffee cup under Saturn",
    styleId: "hand_drawn_outline",
    titleText: "COSMOS CAFE",
  });
  assert.ok(foxAst.svg.includes('data-semantic-layer="character"'));
  assert.ok(foxAst.svg.includes("COSMOS CAFE"));
  assert.equal(foxAst.parity.verdict, "PASS");

  const threeCats = craftVectorIllustration({
    prompt: "Three cats sitting on a wooden windowsill in afternoon sun",
    styleId: "engraving_color",
  });
  assert.ok(threeCats.svg.includes("window-frame") && threeCats.svg.includes("hatch"));
  assert.equal(threeCats.parity.verdict, "PASS");

  const iconGrid = craftVectorIllustration({
    prompt: "Collection of 12 minimal Scandinavian tourism character icons in a grid",
    styleId: "duotone_flat_vector",
  });
  assert.ok(iconGrid.svg.includes('data-grid-item="12"'));
  assert.equal(iconGrid.parity.verdict, "PASS");

  // Zero-payment Freeform LLM Complex Vector Scene Composer (blocks XSS, enforces strictFlat & wobble)
  const freeform = composeFreeformVectorSvg({
    title: "Barista owl pouring latte in Kyoto rain",
    styleId: "hand_drawn_outline",
    strictFlat: true,
    layers: [
      { id: "layer-backdrop", semanticRole: "backdrop", svgMarkup: '<rect width="800" height="800" fill="#fbf8f1"/>' },
      {
        id: "layer-character",
        semanticRole: "owl-barista",
        svgMarkup:
          '<path d="M260 620 C260 360 540 360 540 620 Z" fill="#2563eb"/><circle cx="400" cy="300" r="110" fill="#f97316"/><script>alert(1)</script>',
      },
    ],
  });
  assert.equal(freeform.strictFlatApplied, true);
  assert.ok(freeform.wobbleApplied > 0);
  assert.ok(!freeform.svg.includes("<script>"));
  assert.equal(freeform.parity.verdict, "PASS");

  // Local Open-Source Neural Vector Pipelines ($0 cost, zero OAuth)
  for (const engine of ["free_llm_chat2svg_chromium", "local_comfy_flux_vtracer", "local_starvector_omnisvg"] as const) {
    const oss = buildLocalOssNeuralVectorPipeline({ prompt: "Fox barista", engine });
    assert.equal(oss.requiresPaidApi, false);
    assert.equal(oss.requiresOAuth, false);
    assert.ok(oss.steps.length >= 3);
  }

  const logo = craftLogoSuite({
    brandName: "Nova Craft",
    tagline: "Vector Intelligence",
    archetype: "negative_space_symbol",
    showGridOverlay: true,
  });
  assert.equal(logo.monogramLetters, "NC");
  assert.ok(logo.variants.primaryLockupSvg.includes("Nova Craft"));
  assert.ok(logo.variants.monogramMarkSvg.includes("layer-keyline-grid"));
  assert.ok(logo.variants.monochromePositiveSvg.includes("#09090b"));
  assert.ok(logo.variants.monochromeNegativeSvg.includes("#ffffff"));
  assert.ok(logo.variants.favicon16Svg.includes('viewBox="0 0 16 16"'));
  assert.ok(logo.variants.appIconSvg.includes("url(#logo-nova-craft-app)"));
  assert.ok(logo.wcagContrastLight >= 4.5);
  assert.equal(logo.parity.verdict, "PASS");

  const hostileLogo = craftLogoSuite({
    brandName: "Safe </title><script>alert(73)</script> & Co",
    tagline: "</text><script>alert(73)</script> & ready",
    primaryColor: '#4f46e5" onload="alert(73)',
    accentColor: '#06b6d4"/><script>alert(73)</script><stop offset="',
    darkBgColor: '#090d16"/><script>alert(73)</script><rect fill="',
    lightBgColor: '#ffffff" onload="alert(73)',
  });
  assert.deepEqual(hostileLogo.palette, {
    primary: "#4f46e5",
    accent: "#06b6d4",
    darkBg: "#090d16",
    lightBg: "#ffffff",
  }, "unsafe logo color inputs fall back to fixed hex colors");
  for (const [variant, svg] of Object.entries(hostileLogo.variants)) {
    assert.match(svg, /^<svg\b/i, `${variant} output retains its SVG root`);
    assert.doesNotMatch(svg, /<script|onload\s*=/i, `${variant} output cannot carry active markup`);
  }

  // Chat2SVG layer refinement & Craft-Anything parity error catching
  const refined = refineSvgLayers('<svg viewBox="0 0 100 100"><path fill="#4f46e5" d="M0 0 L10.123456 10"/></svg>', [
    { kind: "recolor", fromHex: "#4f46e5", toHex: "#0ea5e9" },
    { kind: "quantize-decimals", decimals: 2 },
    { kind: "strip-editor-metadata" },
  ]);
  assert.ok(refined.svg.includes("#0ea5e9"));
  assert.ok(refined.svg.includes("10.12"));
  const refinementSource = '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#111111" d="M0 0"/></svg>';
  const hostileRefinement = refineSvgLayers(refinementSource, [
    { kind: "recolor", fromHex: "#111111", toHex: '#ffffff" onload="alert(1)' } as unknown as Parameters<typeof refineSvgLayers>[1][number],
    { kind: "toggle-dark-mode", bgHex: '#000000"/><script>alert(1)</script><path fill="', inkHex: "#ffffff" } as unknown as Parameters<typeof refineSvgLayers>[1][number],
  ]);
  assert.equal(hostileRefinement.svg, refinementSource, "unsafe recolor colors are rejected before modifying the SVG");
  assert.doesNotMatch(hostileRefinement.svg, /onload=|<script|alert\(/i);

  const brokenCheck = verifyVectorCraftParity('<svg><script>alert(1)</script><path d="M0 0 L1.123456 2.123456"/></svg>');
  assert.equal(brokenCheck.verdict, "NEEDS_FIX");
  assert.ok(brokenCheck.issues.some((i) => i.includes("XSS")));
  assert.ok(brokenCheck.issues.some((i) => i.includes("viewBox")));

  const jsx = generateIllustratorExtendScript({
    documentTitle: 'Test"; alert(1); //',
    colorMode: "CMYK",
    exportSvgPath: "~/Desktop/brand.svg",
  });
  assert.ok(jsx.includes("DocumentColorSpace.CMYK"));
  assert.ok(!jsx.includes("alert(1); //"));
  const injectedExportPath = `~/Desktop/out.svg");
app.quit();
new File("attacker.svg`;
  const jsxPathAttack = generateIllustratorExtendScript({ documentTitle: "Safe title", exportSvgPath: injectedExportPath });
  const safeInjectedPath = injectedExportPath.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 4096);
  assert.ok(jsxPathAttack.includes(`new File(${JSON.stringify(safeInjectedPath)})`), "export paths remain one escaped ExtendScript string literal");
  assert.equal(jsxPathAttack.includes("\napp.quit()"), false, "control characters cannot break out of the generated path literal");

  const wf = buildRecraftAndComfyWorkflow({
    prompt: "Editorial botanical owl",
    styleId: "botanical_macro",
    mode: "logo_and_vectorize",
  });
  assert.equal(wf.recraftRemoteMcpUrl, "https://mcp.recraft.ai/mcp");
  assert.equal(wf.ideogramVectorizerUrl, "https://ideogram.ai/tools/vectorizer/");
  assert.equal(wf.mcpCallPlan.length, 2);
  assert.ok(CRAFT_ANYTHING_DESIGN_SCALE.contrast.minNormalText === 4.5);
});

test("Store catalogRevision 26 equips Graphic Design crew with mcp_vector_studio, Recraft-free complex vector skill & scrubs secret env", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-vector-studio-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    assert.ok(store.catalogRevision >= 26);
    for (const sid of [
      "skill_gd_vector_illustration_craft",
      "skill_gd_recraft_complex_vector_craft",
      "skill_gd_logo_brand_geometry",
      "skill_gd_craft_anything_design_study",
    ]) {
      const sk = store.skill(sid);
      assert.ok(sk, `skill ${sid} exists`);
      assert.equal(sk!.topic, "design-creative");
    }

    const gdStudio = store.agent("agent_gd_studio")!;
    assert.ok(gdStudio.skills.includes("skill_gd_vector_illustration_craft"));
    assert.ok(gdStudio.skills.includes("skill_gd_recraft_complex_vector_craft"));
    assert.ok(gdStudio.skills.includes("skill_gd_logo_brand_geometry"));
    assert.ok(gdStudio.skills.includes("skill_gd_craft_anything_design_study"));
    assert.ok(gdStudio.mcpServers.includes(VECTOR_STUDIO_MCP_ID));

    const gdTeam = store.team("team_graphic_design")!;
    for (const rid of ["res_mcp_recraft_remote", "res_site_ideogram_vectorizer", "res_repo_vtracer", "res_mcp_illustrator_local", "res_repo_craft_anything"]) {
      assert.ok(gdTeam.resources.some((r) => r.id === rid), `Graphic Design team has resource ${rid}`);
    }
    assert.ok(DESIGN_APPROVED_KNOWLEDGE_HOSTS.has("ideogram.ai"));
    assert.ok(DESIGN_APPROVED_KNOWLEDGE_HOSTS.has("mcp.recraft.ai"));

    const vecMcp = vectorStudioMcpConfig({
      url: "http://127.0.0.1:4777",
      token: "secret-vector-tok",
      dataDir: dir,
    });
    const ws = join(dir, "ag-ws");
    await writeGeminiSettings([vecMcp], ws);
    await writeQwenSettings([vecMcp], ws);
    const { readFileSync } = await import("node:fs");
    assert.ok(!readFileSync(join(ws, ".gemini/settings.json"), "utf8").includes("secret-vector-tok"));
    assert.ok(!readFileSync(join(ws, ".qwen/settings.json"), "utf8").includes("secret-vector-tok"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
