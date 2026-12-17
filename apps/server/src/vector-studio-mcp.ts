import { createInterface } from "node:readline";
import { readFile } from "node:fs/promises";
import {
  buildLocalOssNeuralVectorPipeline,
  buildRecraftAndComfyWorkflow,
  composeFreeformVectorSvg,
  craftLogoSuite,
  craftVectorIllustration,
  generateIllustratorExtendScript,
  refineSvgLayers,
  resolveRealPathInsideRoot,
  VECTOR_ART_STYLES,
  vectorizeRasterToSvg,
  verifyVectorCraftParity,
  type FreeformVectorLayerInput,
  type OssNeuralPipelineEngine,
  type SvgRefinementOperation,
} from "@opencrew/core";

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_NAME = "opencrew-vector-studio";
const SERVER_VERSION = "0.1.0";

const TOOLS = [
  {
    name: "vector_craft_illustration",
    description:
      "Create layered, editable SVG vector illustrations (including articulated characters/mascots, editorial scenes, multi-item icon grids, botanicals, architecture & isometric worlds) across 14 Recraft/editorial styles with semantic <g> layers & parity report (zero cost, zero OAuth).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Subject & art direction prompt for the vector illustration." },
        styleId: { type: "string", description: "Vector/digital illustration style preset ID (default: editorial_bold_blocking)." },
        aspectRatio: { type: "string", enum: ["1:1", "16:9", "4:5", "9:16", "4:3"] },
        palette: { type: "array", items: { type: "string" }, description: "Optional [bg, primary, secondary, accent, ink] hex overrides." },
        complexity: { type: "string", enum: ["minimal", "balanced", "rich"] },
        subjectKind: {
          type: "string",
          enum: [
            "auto",
            "character",
            "mascot",
            "editorial-scene",
            "icon-grid",
            "botanical",
            "architecture",
            "abstract",
            "landscape",
            "badge-scene",
            "isometric",
          ],
        },
        titleText: { type: "string", description: "Optional poster/editorial headline typography." },
        gridCount: { type: "number", description: "When subjectKind is icon-grid, number of icons (4..12)." },
        uid: { type: "string" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "vector_compose_freeform_svg",
    description:
      "Assemble, sanitize, style-finish, and parity-verify arbitrary LLM-authored complex vector scenes, custom characters, hand-drawn illustrations, or multi-layer posters directly from free/OSS OpenCrew models ($0 cost, zero Recraft payment/OAuth). Automatically applies hand-drawn ink wobble, risograph halftone, woodcut cross-hatching, 3D plush shading, or strict flat-fill solid color discipline.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Scene title & accessible aria-label." },
        styleId: { type: "string", description: "Optional finish preset (e.g. hand_drawn_outline, grain_risograph, editorial_bold_blocking, engraving_color)." },
        width: { type: "number" },
        height: { type: "number" },
        palette: { type: "array", items: { type: "string" }, description: "2-5 hex colors [bg, primary, secondary, accent, ink]." },
        strictFlat: { type: "boolean", description: "Recraft vector_illustration strict flat mode: zero gradients, solid closed shapes only." },
        handDrawnWobble: { type: "number", description: "Organic pen wobble amplitude 0..8 (auto-enabled for hand_drawn_outline / ukiyoe_woodblock)." },
        customDefs: { type: "string", description: "Optional SVG <linearGradient>/<clipPath>/<pattern> defs markup." },
        layers: {
          type: "array",
          description: "Ordered semantic layers: [{ id, semanticRole, svgMarkup, opacity }].",
          items: { type: "object" },
        },
        rawSvg: { type: "string", description: "Optional raw full <svg> document to wrap, sanitize, style-finish & parity-verify." },
      },
      required: ["title"],
    },
  },
  {
    name: "vector_build_oss_neural_pipeline",
    description:
      "Generate a 100% free, zero-payment, zero-OAuth open-source neural vector workflow (free_llm_chat2svg_chromium using your connected OpenCrew model + Playwright Chromium visual critique, local_comfy_flux_vtracer using FLUX.1-schnell + VTracer, or local_starvector_omnisvg).",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        styleId: { type: "string" },
        engine: { type: "string", enum: ["free_llm_chat2svg_chromium", "local_comfy_flux_vtracer", "local_starvector_omnisvg"] },
        palette: { type: "array", items: { type: "string" } },
      },
      required: ["prompt"],
    },
  },
  {
    name: "vector_craft_logo_suite",
    description:
      "Architect a complete vector brand identity suite (Primary Lockup, Monogram Mark, Monochrome Positive & Negative, 16px Favicon, App Icon) with Golden Ratio grid guides, WCAG contrast metrics & print bleed specs.",
    inputSchema: {
      type: "object",
      properties: {
        brandName: { type: "string", description: "Brand or company name." },
        tagline: { type: "string", description: "Optional brand tagline/descriptor." },
        archetype: {
          type: "string",
          enum: ["geometric_monogram", "emblem_badge", "minimal_wordmark_lockup", "negative_space_symbol", "abstract_ribbon_gradient", "pixel_grid_app_icon"],
        },
        primaryColor: { type: "string" },
        accentColor: { type: "string" },
        darkBgColor: { type: "string" },
        lightBgColor: { type: "string" },
        showGridOverlay: { type: "boolean" },
      },
      required: ["brandName"],
    },
  },
  {
    name: "vector_trace_raster_to_svg",
    description:
      "Trace a PNG image file or base64 RGBA grid into crisp stacked Cubic Bezier SVG layers (VTracer/Ideogram-style color quantization, speckle removal, gap-free painter stacking, curve smoothing).",
    inputSchema: {
      type: "object",
      properties: {
        pngPath: { type: "string", description: "Workspace PNG file path to trace." },
        pngBase64: { type: "string", description: "Base64-encoded PNG bytes (alternative to pngPath)." },
        preset: { type: "string", enum: ["logo", "illustration", "photo", "bw"] },
        maxColors: { type: "number" },
        filterSpeckle: { type: "number" },
        cornerThresholdDeg: { type: "number" },
        simplifyTolerance: { type: "number" },
        hierarchical: { type: "string", enum: ["stacked", "cutout"] },
        palette: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "vector_refine_svg_layer",
    description:
      "Apply iterative structural & color edits to existing SVG markup (recolor hexes, toggle dark-mode polarity, normalize stroke weights/round caps, strip editor bloat, quantize float decimals).",
    inputSchema: {
      type: "object",
      properties: {
        svg: { type: "string", description: "Input SVG markup to refine." },
        operations: {
          type: "array",
          description: "Ordered operations such as [{ kind: 'recolor', fromHex, toHex }, { kind: 'strip-editor-metadata' }].",
          items: { type: "object" },
        },
      },
      required: ["svg", "operations"],
    },
  },
  {
    name: "vector_verify_craft_parity",
    description:
      "Audit SVG artwork against Craft-Anything design standards (viewBox validity, XSS safety, SVGO float precision, semantic hierarchy, WCAG contrast) and return a 0..100 PASS/NEEDS_FIX report.",
    inputSchema: {
      type: "object",
      properties: {
        svg: { type: "string" },
        backgroundHex: { type: "string" },
        foregroundHex: { type: "string" },
        minContrast: { type: "number" },
      },
      required: ["svg"],
    },
  },
  {
    name: "vector_export_illustrator_jsx",
    description:
      "Generate parameterized Adobe Illustrator ExtendScript (.jsx) compatible with krVatsal/illustrator-mcp for offline artboards, RGB/CMYK layers, and clean SVG export.",
    inputSchema: {
      type: "object",
      properties: {
        documentTitle: { type: "string" },
        widthPt: { type: "number" },
        heightPt: { type: "number" },
        colorMode: { type: "string", enum: ["RGB", "CMYK"] },
        layers: { type: "array", items: { type: "object" } },
        exportSvgPath: { type: "string" },
      },
      required: ["documentTitle"],
    },
  },
  {
    name: "vector_build_recraft_comfy",
    description:
      "Compile ready-to-run Recraft Remote MCP (https://mcp.recraft.ai/mcp) tool call plans + ComfyUI-RecraftAI node graphs + Ideogram Vectorizer handoff specs.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        styleId: { type: "string" },
        mode: { type: "string", enum: ["vector_illustration", "digital_illustration", "logo_and_vectorize"] },
        size: { type: "string" },
      },
      required: ["prompt"],
    },
  },
];

const GUIDED_PROMPTS = [
  {
    name: "compose_complex_recraft_scene_free",
    description:
      "8-part Recraft architectural scene & character workflow using connected OpenCrew LLMs + vector_compose_freeform_svg + Chromium self-critique ($0, zero OAuth).",
  },
  {
    name: "brand_logo_system",
    description: "Craft-Anything study + Recraft Logo Maker geometry workflow for full SVG logo suites.",
  },
  {
    name: "editorial_vector_illustration",
    description: "StarVector/OmniSVG layered illustration prompt -> refine -> Craft-Anything parity check loop.",
  },
  {
    name: "raster_to_clean_vector",
    description: "VTracer/Ideogram color clustering -> Bézier spline fitting -> SVGO quantization & WCAG verify.",
  },
];

function send(msg: Record<string, unknown>) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function sendResult(id: unknown, result: unknown) {
  send({ jsonrpc: "2.0", id, result });
}

function sendError(id: unknown, code: number, message: string) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req: { id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    req = JSON.parse(trimmed) as { id?: unknown; method?: string; params?: Record<string, unknown> };
  } catch {
    return;
  }

  void (async () => {
    const id = req.id;
    const params = req.params ?? {};

    if (req.method === "initialize") {
      return sendResult(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {}, prompts: {}, resources: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      });
    }
    if (req.method === "notifications/initialized") return;
    if (req.method === "ping") return sendResult(id, {});
    if (req.method === "tools/list") return sendResult(id, { tools: TOOLS });
    if (req.method === "prompts/list") return sendResult(id, { prompts: GUIDED_PROMPTS });
    if (req.method === "resources/list") {
      return sendResult(id, {
        resources: [
          {
            uri: "vector://styles",
            name: "Vector & Digital Illustration Styles (14 presets)",
            mimeType: "application/json",
          },
        ],
      });
    }
    if (req.method === "resources/read") {
      return sendResult(id, {
        contents: [
          {
            uri: String(params.uri ?? "vector://styles"),
            mimeType: "application/json",
            text: JSON.stringify(VECTOR_ART_STYLES, null, 2),
          },
        ],
      });
    }

    if (req.method !== "tools/call") {
      if (id !== undefined) return sendError(id, -32601, `Unknown method: ${req.method}`);
      return;
    }

    const name = String(params.name ?? "");
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    try {
      let out: unknown;
      if (name === "vector_craft_illustration") {
        out = craftVectorIllustration({
          prompt: String(args.prompt ?? "Modern editorial geometric landscape"),
          styleId: typeof args.styleId === "string" ? args.styleId : undefined,
          aspectRatio: typeof args.aspectRatio === "string" ? (args.aspectRatio as "1:1") : undefined,
          palette: Array.isArray(args.palette) ? args.palette.map(String) : undefined,
          complexity: typeof args.complexity === "string" ? (args.complexity as "balanced") : undefined,
          subjectKind: typeof args.subjectKind === "string" ? (args.subjectKind as "auto") : undefined,
          titleText: typeof args.titleText === "string" ? args.titleText : undefined,
          gridCount: typeof args.gridCount === "number" ? args.gridCount : undefined,
          uid: typeof args.uid === "string" ? args.uid : undefined,
        });
      } else if (name === "vector_compose_freeform_svg") {
        out = composeFreeformVectorSvg({
          title: String(args.title ?? "Custom Vector Scene"),
          styleId: typeof args.styleId === "string" ? args.styleId : undefined,
          width: typeof args.width === "number" ? args.width : undefined,
          height: typeof args.height === "number" ? args.height : undefined,
          palette: Array.isArray(args.palette) ? args.palette.map(String) : undefined,
          strictFlat: typeof args.strictFlat === "boolean" ? args.strictFlat : undefined,
          handDrawnWobble: typeof args.handDrawnWobble === "number" ? args.handDrawnWobble : undefined,
          customDefs: typeof args.customDefs === "string" ? args.customDefs : undefined,
          layers: Array.isArray(args.layers) ? (args.layers as FreeformVectorLayerInput[]) : undefined,
          rawSvg: typeof args.rawSvg === "string" ? args.rawSvg : undefined,
        });
      } else if (name === "vector_build_oss_neural_pipeline") {
        out = buildLocalOssNeuralVectorPipeline({
          prompt: String(args.prompt ?? "Editorial character illustration"),
          styleId: typeof args.styleId === "string" ? args.styleId : undefined,
          engine: typeof args.engine === "string" ? (args.engine as OssNeuralPipelineEngine) : undefined,
          palette: Array.isArray(args.palette) ? args.palette.map(String) : undefined,
        });
      } else if (name === "vector_craft_logo_suite") {
        out = craftLogoSuite({
          brandName: String(args.brandName ?? "Atelier"),
          tagline: typeof args.tagline === "string" ? args.tagline : undefined,
          archetype: typeof args.archetype === "string" ? (args.archetype as "geometric_monogram") : undefined,
          primaryColor: typeof args.primaryColor === "string" ? args.primaryColor : undefined,
          accentColor: typeof args.accentColor === "string" ? args.accentColor : undefined,
          darkBgColor: typeof args.darkBgColor === "string" ? args.darkBgColor : undefined,
          lightBgColor: typeof args.lightBgColor === "string" ? args.lightBgColor : undefined,
          showGridOverlay: Boolean(args.showGridOverlay),
        });
      } else if (name === "vector_trace_raster_to_svg") {
        let pngBuffer: Buffer | undefined;
        if (typeof args.pngBase64 === "string" && args.pngBase64.trim()) {
          const cleanB64 = args.pngBase64.includes(",") ? args.pngBase64.split(",")[1]! : args.pngBase64;
          pngBuffer = Buffer.from(cleanB64, "base64");
        } else if (typeof args.pngPath === "string" && args.pngPath.trim()) {
          const root = process.env.OPENCREW_WORKSPACE || process.env.OPENCREW_AGENT_WORKSPACE || process.cwd();
          const safePath = await resolveRealPathInsideRoot(root, args.pngPath.trim());
          pngBuffer = await readFile(safePath);
        } else {
          throw new Error("Provide either pngPath or pngBase64.");
        }
        out = vectorizeRasterToSvg(
          { pngBuffer },
          {
            preset: typeof args.preset === "string" ? (args.preset as "illustration") : undefined,
            maxColors: typeof args.maxColors === "number" ? args.maxColors : undefined,
            filterSpeckle: typeof args.filterSpeckle === "number" ? args.filterSpeckle : undefined,
            cornerThresholdDeg: typeof args.cornerThresholdDeg === "number" ? args.cornerThresholdDeg : undefined,
            simplifyTolerance: typeof args.simplifyTolerance === "number" ? args.simplifyTolerance : undefined,
            hierarchical: typeof args.hierarchical === "string" ? (args.hierarchical as "stacked") : undefined,
            palette: Array.isArray(args.palette) ? args.palette.map(String) : undefined,
          },
        );
      } else if (name === "vector_refine_svg_layer") {
        out = refineSvgLayers(
          String(args.svg ?? ""),
          (Array.isArray(args.operations) ? args.operations : []) as SvgRefinementOperation[],
        );
      } else if (name === "vector_verify_craft_parity") {
        out = verifyVectorCraftParity(String(args.svg ?? ""), {
          backgroundHex: typeof args.backgroundHex === "string" ? args.backgroundHex : undefined,
          foregroundHex: typeof args.foregroundHex === "string" ? args.foregroundHex : undefined,
          minContrast: typeof args.minContrast === "number" ? args.minContrast : undefined,
        });
      } else if (name === "vector_export_illustrator_jsx") {
        out = {
          extendScript: generateIllustratorExtendScript({
            documentTitle: String(args.documentTitle ?? "OpenCrew_Vector_Art"),
            widthPt: typeof args.widthPt === "number" ? args.widthPt : undefined,
            heightPt: typeof args.heightPt === "number" ? args.heightPt : undefined,
            colorMode: args.colorMode === "CMYK" ? "CMYK" : "RGB",
            layers: Array.isArray(args.layers) ? (args.layers as Array<{ name: string; fillHex?: string }>) : undefined,
            exportSvgPath: typeof args.exportSvgPath === "string" ? args.exportSvgPath : undefined,
          }),
        };
      } else if (name === "vector_build_recraft_comfy") {
        out = buildRecraftAndComfyWorkflow({
          prompt: String(args.prompt ?? "Minimal geometric editorial illustration"),
          styleId: typeof args.styleId === "string" ? args.styleId : undefined,
          mode: typeof args.mode === "string" ? (args.mode as "vector_illustration") : undefined,
          size: typeof args.size === "string" ? args.size : undefined,
        });
      } else {
        throw new Error(`Unknown Vector Studio MCP tool: ${name}`);
      }

      return sendResult(id, {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        structuredContent: out,
      });
    } catch (err) {
      return sendResult(id, {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      });
    }
  })();
});
