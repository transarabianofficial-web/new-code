import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import type { McpServer } from "@opencrew/contracts";
import { sanitizeSvgFragment } from "./svg-icon-craft";

export const VECTOR_STUDIO_MCP_ID = "mcp_vector_studio";

export function resolveVectorStudioBridge(): { command: string; args: string[] } {
  const explicit = process.env.OPENCREW_VECTOR_STUDIO_MCP;
  if (explicit) return { command: process.execPath, args: [explicit] };
  const here = dirname(fileURLToPath(import.meta.url));
  const repoBridge = resolve(here, "../../../apps/server/src/vector-studio-mcp.ts");
  if (existsSync(repoBridge)) {
    return { command: process.execPath, args: ["--import", "tsx", repoBridge] };
  }
  const sibling = join(here, "vector-studio-mcp.js");
  return { command: process.execPath, args: [sibling] };
}

export function vectorStudioMcpConfig(env: {
  url: string;
  token: string;
  dataDir: string;
  agentId?: string;
}): McpServer {
  const bridge = resolveVectorStudioBridge();
  return {
    id: VECTOR_STUDIO_MCP_ID,
    name: "Vector, Logo & Illustration Studio",
    description:
      "Built-in Graphic Design & Brand AI MCP: layered vector illustrations across 14 Recraft/editorial styles, full logo suites, pure-TS raster-to-SVG spline tracing, semantic layer editing, Craft-Anything parity audits, and Adobe Illustrator ExtendScript & Recraft/ComfyUI workflow generation.",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env: {
      OPENCREW_CRAFT_URL: env.url,
      OPENCREW_BROWSER_URL: env.url,
      OPENCREW_BROWSER_TOKEN: "",
      OPENCREW_DATA_DIR: env.dataDir,
      ...(env.agentId ? { OPENCREW_AGENT_ID: env.agentId } : {}),
    },
    enabled: true,
  };
}

// ---------------------------------------------------------------------------
// 1. Craft-Anything Reference Design Scale & Clean-Room Provenance Tokens
// ---------------------------------------------------------------------------

export const CRAFT_ANYTHING_DESIGN_SCALE = {
  headings: { title: 26, section: 18, card: 16 },
  text: { lead: 17, body: 15, small: 14, label: 13, caption: 12, tiny: 11, code: 12.5 },
  leadingMultiplier: 1.45,
  spacing: { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
  radii: { sm: 4, md: 6, lg: 8, pill: 9999 },
  contrast: { minNormalText: 4.5, minLargeText: 3.0, minUiControl: 3.0 },
} as const;

// ---------------------------------------------------------------------------
// 2. Vector, Illustration & Logo Taxonomy (Recraft / Ideogram / Editorial)
// ---------------------------------------------------------------------------

export type VectorArtStyleId =
  | "editorial_bold_blocking"
  | "2d_art_poster"
  | "hand_drawn_outline"
  | "grain_risograph"
  | "handmade_3d_felt"
  | "engraving_color"
  | "pixel_art"
  | "retro_psychedelic_poster"
  | "vaporwave_gradient"
  | "botanical_macro"
  | "ukiyoe_woodblock"
  | "isometric_technical"
  | "duotone_flat_vector"
  | "linocut_monochrome";

export type LogoArchetype =
  | "geometric_monogram"
  | "emblem_badge"
  | "minimal_wordmark_lockup"
  | "negative_space_symbol"
  | "abstract_ribbon_gradient"
  | "pixel_grid_app_icon";

export interface VectorArtStyleSpec {
  id: VectorArtStyleId;
  name: string;
  family: "digital_illustration" | "vector_illustration" | "editorial";
  recraftStyle: "digital_illustration" | "vector_illustration";
  recraftSubstyle: string;
  palette: [string, string, string, string, string]; // [bg, primary, secondary, accent, ink]
  strokeWidth: number;
  cornerDiscipline: "sharp" | "rounded" | "organic";
  textureGrain: number; // 0..1
  promptHints: string;
}

export const VECTOR_ART_STYLES: VectorArtStyleSpec[] = [
  {
    id: "editorial_bold_blocking",
    name: "Editorial Bold Color Blocking",
    family: "editorial",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "2d_art_poster",
    palette: ["#2d1636", "#ff5c4d", "#f5b82e", "#fff4e6", "#160a1c"],
    strokeWidth: 3.2,
    cornerDiscipline: "organic",
    textureGrain: 0.28,
    promptHints: "bold diagonal composition, confident thick ink contours, flat coral & mustard blocking on deep plum ground, tactile riso grain",
  },
  {
    id: "2d_art_poster",
    name: "Modern 2D Art Poster",
    family: "digital_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "2d_art_poster_2",
    palette: ["#0f172a", "#38bdf8", "#f43f5e", "#facc15", "#f8fafc"],
    strokeWidth: 0,
    cornerDiscipline: "sharp",
    textureGrain: 0.14,
    promptHints: "clean architectural Bauhaus geometry, stacked silkscreen planes, crisp vector edge contrast, poster balance",
  },
  {
    id: "hand_drawn_outline",
    name: "Hand-Drawn Expressive Outline",
    family: "vector_illustration",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "hand_drawn_outline",
    palette: ["#fbf8f1", "#2563eb", "#f97316", "#10b981", "#1e1b18"],
    strokeWidth: 2.6,
    cornerDiscipline: "organic",
    textureGrain: 0.12,
    promptHints: "tactile ink-pen outline, warm cream paper ground, spot color fills offset deliberately, clean editable strokes",
  },
  {
    id: "grain_risograph",
    name: "Grain & Risograph Print",
    family: "digital_illustration",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "grain",
    palette: ["#f6efe4", "#e11d48", "#1d4ed8", "#f59e0b", "#18181b"],
    strokeWidth: 1.5,
    cornerDiscipline: "rounded",
    textureGrain: 0.48,
    promptHints: "two-pass soy-ink overprint misregistration, stippled halftone grain shadows, vibrant warm poster warmth",
  },
  {
    id: "handmade_3d_felt",
    name: "Tactile Soft Layered Vector",
    family: "digital_illustration",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "handmade_3d",
    palette: ["#11131a", "#a3e635", "#facc15", "#38bdf8", "#f8fafc"],
    strokeWidth: 0,
    cornerDiscipline: "rounded",
    textureGrain: 0.22,
    promptHints: "sculpted layered felt depths, soft rim highlights, tactile radial gradients, cozy collectible character craft",
  },
  {
    id: "engraving_color",
    name: "Color Woodcut Engraving",
    family: "vector_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "engraving_color",
    palette: ["#f4ebd9", "#0f766e", "#b45309", "#9f1239", "#1c1917"],
    strokeWidth: 1.4,
    cornerDiscipline: "sharp",
    textureGrain: 0.18,
    promptHints: "fine parallel hatch lines, antique botanical folio precision, muted ochre & verdigris washes",
  },
  {
    id: "pixel_art",
    name: "Crisp 16-Bit Isometric Pixel Vector",
    family: "digital_illustration",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "pixel_art",
    palette: ["#141026", "#22d3ee", "#f472b6", "#fde047", "#ffffff"],
    strokeWidth: 0,
    cornerDiscipline: "sharp",
    textureGrain: 0,
    promptHints: "integer pixel grid alignment, shape-rendering crispEdges, limited curated retro palette",
  },
  {
    id: "retro_psychedelic_poster",
    name: "1970s Retro Eco Poster",
    family: "editorial",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "2d_art_poster",
    palette: ["#f9ebd2", "#ea580c", "#ca8a04", "#0d9488", "#3b1d0a"],
    strokeWidth: 2.2,
    cornerDiscipline: "organic",
    textureGrain: 0.34,
    promptHints: "warm earthy tangerine & avocado arches, flowing ribbon waves, nostalgic 1970s print poster harmony",
  },
  {
    id: "vaporwave_gradient",
    name: "Atmospheric Neon Diffusion",
    family: "digital_illustration",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "2d_art_poster",
    palette: ["#090617", "#3b82f6", "#ec4899", "#22d3ee", "#e2e8f0"],
    strokeWidth: 0,
    cornerDiscipline: "rounded",
    textureGrain: 0.08,
    promptHints: "liquid neon chromatic gradients, luminous atmospheric silhouettes, subtle glow depth without harsh clutter",
  },
  {
    id: "botanical_macro",
    name: "Botanical Macro Vector",
    family: "vector_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "2d_art_poster_2",
    palette: ["#27545a", "#fdf6e9", "#f4c977", "#e04f3e", "#123236"],
    strokeWidth: 1.2,
    cornerDiscipline: "organic",
    textureGrain: 0.16,
    promptHints: "layered cream petals over dusty teal flat ground, centered botanical specimen poise, crisp stamen accents",
  },
  {
    id: "ukiyoe_woodblock",
    name: "Modern Ukiyo-e Woodblock Linework",
    family: "editorial",
    recraftStyle: "digital_illustration",
    recraftSubstyle: "engraving_color",
    palette: ["#efe4cf", "#355c4e", "#c86d44", "#2b4162", "#1e1a16"],
    strokeWidth: 1.8,
    cornerDiscipline: "organic",
    textureGrain: 0.32,
    promptHints: "carved sumi-ink contours, mineral sepia & muted indigo washes, balanced asymmetric slice-of-life framing",
  },
  {
    id: "isometric_technical",
    name: "Isometric Technical Diagram",
    family: "vector_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "enterprise",
    palette: ["#0b1120", "#0ea5e9", "#6366f1", "#10b981", "#e2e8f0"],
    strokeWidth: 1.75,
    cornerDiscipline: "sharp",
    textureGrain: 0,
    promptHints: "30-degree true isometric grid projection, crisp modular depth planes, clean technical highlights",
  },
  {
    id: "duotone_flat_vector",
    name: "Duotone Product Spot Vector",
    family: "vector_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "enterprise",
    palette: ["#ffffff", "#4f46e5", "#c7d2fe", "#06b6d4", "#0f172a"],
    strokeWidth: 2.0,
    cornerDiscipline: "rounded",
    textureGrain: 0,
    promptHints: "SaaS onboarding clarity, uniform stroke caps, 20% tint backing plates, high-contrast focal spot",
  },
  {
    id: "linocut_monochrome",
    name: "High-Contrast Linocut Stamp",
    family: "vector_illustration",
    recraftStyle: "vector_illustration",
    recraftSubstyle: "b_and_w",
    palette: ["#fafaf9", "#18181b", "#52525b", "#e4e4e7", "#09090b"],
    strokeWidth: 0,
    cornerDiscipline: "sharp",
    textureGrain: 0.2,
    promptHints: "carved single-ink relief aesthetic, sharp negative-space cutouts, bold graphic legibility at any print scale",
  },
];

export function findVectorArtStyle(idOrQuery: string): VectorArtStyleSpec {
  const q = idOrQuery.trim().toLowerCase();
  const exact = VECTOR_ART_STYLES.find((s) => s.id === q);
  if (exact) return exact;
  const fuzzy = VECTOR_ART_STYLES.find(
    (s) =>
      s.id.includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.recraftSubstyle.includes(q) ||
      s.promptHints.toLowerCase().includes(q),
  );
  return fuzzy ?? VECTOR_ART_STYLES[0]!;
}

// ---------------------------------------------------------------------------
// 3. Color & WCAG Contrast Geometry Helpers
// ---------------------------------------------------------------------------

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function round(n: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function seededRand(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let s = h >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100_000) / 100_000;
  };
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0];
  }
  return [15, 23, 42];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const rgb = parseHexRgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
  };
  const la = lum(hexA);
  const lb = lum(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return round((lighter + 0.05) / (darker + 0.05), 2);
}

function xmlEscape(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeIdToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "vec";
}

// ---------------------------------------------------------------------------
// 4. Pure-TypeScript PNG Decoder + VTracer-Inspired Raster -> Bezier SVG Engine
// ---------------------------------------------------------------------------

export interface RasterVectorizeConfig {
  /** 1..8 (default 5): bits kept per channel during color quantization. */
  colorPrecision?: number;
  /** Minimum pixel area kept; smaller clusters are absorbed (speckle filter). */
  filterSpeckle?: number;
  /** Maximum distinct color layers (2..24, default 10). */
  maxColors?: number;
  /** 0..180 corner sharpness threshold in degrees (default 60). */
  cornerThresholdDeg?: number;
  /** Ramer-Douglas-Peucker simplification epsilon in pixels (default 1.2). */
  simplifyTolerance?: number;
  /** Decimal precision for SVG coordinates (0..4, default 2). */
  pathPrecision?: number;
  /** "stacked" (painter overlap, gap-free like VTracer) or "cutout". */
  hierarchical?: "stacked" | "cutout";
  /** Preset tuning profile matching VTracer/Ideogram Vectorizer presets. */
  preset?: "logo" | "illustration" | "photo" | "bw";
  /** Optional target palette hexes to snap quantized regions onto brand colors. */
  palette?: string[];
  /** Scale output viewBox coordinate space (optional). */
  scale?: number;
}

export interface VectorizedSvgResult {
  svg: string;
  width: number;
  height: number;
  palette: string[];
  layerCount: number;
  pathCount: number;
  vertexCount: number;
  specklesFiltered: number;
  configUsed: Required<Omit<RasterVectorizeConfig, "palette" | "preset">> & { preset: string };
}

/**
 * Clean-room zero-dependency PNG decoder (IHDR + zlib IDAT, 8-bit Grayscale / RGB / RGBA).
 */
export function decodePngBuffer(png: Buffer): { width: number; height: number; rgba: Uint8Array } {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.length < 24 || sig.some((b, idx) => png[idx] !== b)) {
    throw new Error("Input buffer is not a valid PNG signature.");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > png.length) break;

    if (type === "IHDR") {
      width = png.readUInt32BE(dataStart);
      height = png.readUInt32BE(dataStart + 4);
      bitDepth = png[dataStart + 8] ?? 8;
      colorType = png[dataStart + 9] ?? 6;
      const interlace = png[dataStart + 12] ?? 0;
      if (bitDepth !== 8) throw new Error(`Only 8-bit PNG bit depth is supported (got ${bitDepth}).`);
      if (interlace !== 0) throw new Error("Adam7 interlaced PNG is not supported cleanly; re-save non-interlaced.");
    } else if (type === "IDAT") {
      idatChunks.push(png.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || width > 2048 || height > 2048) {
    throw new Error(`PNG dimensions out of safe bounds: ${width}x${height}`);
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
  if (channels === 0) {
    throw new Error(`Unsupported PNG colorType=${colorType}; use RGB/RGBA/Grayscale PNG or pass raw RGBA pixels.`);
  }

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * channels;
  const unfilter = new Uint8Array(height * stride);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  let srcPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[srcPos++] ?? 0;
    const rowOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const byte = raw[srcPos++] ?? 0;
      const a = x >= channels ? unfilter[rowOff + x - channels]! : 0;
      const b = y > 0 ? unfilter[prevOff + x]! : 0;
      const c = y > 0 && x >= channels ? unfilter[prevOff + x - channels]! : 0;
      let val = byte;
      if (filter === 1) val = (byte + a) & 0xff;
      else if (filter === 2) val = (byte + b) & 0xff;
      else if (filter === 3) val = (byte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paeth(a, b, c)) & 0xff;
      unfilter[rowOff + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    const d = i * 4;
    if (channels === 4) {
      rgba[d] = unfilter[s]!;
      rgba[d + 1] = unfilter[s + 1]!;
      rgba[d + 2] = unfilter[s + 2]!;
      rgba[d + 3] = unfilter[s + 3]!;
    } else if (channels === 3) {
      rgba[d] = unfilter[s]!;
      rgba[d + 1] = unfilter[s + 1]!;
      rgba[d + 2] = unfilter[s + 2]!;
      rgba[d + 3] = 255;
    } else if (channels === 2) {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = unfilter[s]!;
      rgba[d + 3] = unfilter[s + 1]!;
    } else {
      rgba[d] = rgba[d + 1] = rgba[d + 2] = unfilter[s]!;
      rgba[d + 3] = 255;
    }
  }
  return { width, height, rgba };
}

type Pt = [number, number];

function dpSimplify(points: Pt[], tol: number): Pt[] {
  if (points.length <= 3 || tol <= 0) return points;
  const distSeg = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq, 0, 1);
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  };

  let maxD = 0;
  let split = 0;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distSeg(points[i]!, first, last);
    if (d > maxD) {
      maxD = d;
      split = i;
    }
  }
  if (maxD > tol) {
    const left = dpSimplify(points.slice(0, split + 1), tol);
    const right = dpSimplify(points.slice(split), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function fitPolygonToCubicPath(
  pts: Pt[],
  cornerThresholdDeg: number,
  precision: number,
  scale = 1,
): { d: string; vertices: number } {
  if (pts.length < 3) return { d: "", vertices: 0 };
  const n = pts.length;
  const fmt = (v: number) => round(v * scale, precision);
  const cornerCos = Math.cos((cornerThresholdDeg * Math.PI) / 180);

  const isCorner = (i: number): boolean => {
    const prev = pts[(i - 1 + n) % n]!;
    const curr = pts[i]!;
    const next = pts[(i + 1) % n]!;
    const ux = prev[0] - curr[0];
    const uy = prev[1] - curr[1];
    const vx = next[0] - curr[0];
    const vy = next[1] - curr[1];
    const lu = Math.hypot(ux, uy) || 1;
    const lv = Math.hypot(vx, vy) || 1;
    // Dot close to -1 => straight (angle ~180 deg). Dot > -cornerCos => sharp corner!
    const cosInterior = (ux * vx + uy * vy) / (lu * lv);
    return cosInterior > -cornerCos;
  };

  let d = `M${fmt(pts[0]![0])} ${fmt(pts[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;

    if (isCorner(i) && isCorner((i + 1) % n)) {
      d += ` L${fmt(p2[0])} ${fmt(p2[1])}`;
    } else {
      // Catmull-Rom -> Cubic Bezier control points (alpha tension = 1/6)
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p2[0])} ${fmt(p2[1])}`;
    }
  }
  d += " Z";
  return { d, vertices: n };
}

function traceMaskContours(mask: Uint8Array, w: number, h: number): Pt[][] {
  // Trace topological pixel boundary edges: edge from vertex (x,y)->(x2,y2) when left side is inside, right is outside
  type Edge = { sx: number; sy: number; ex: number; ey: number };
  const edgesByStart = new Map<string, Edge[]>();
  const addEdge = (sx: number, sy: number, ex: number, ey: number) => {
    const key = `${sx},${sy}`;
    const list = edgesByStart.get(key) ?? [];
    list.push({ sx, sy, ex, ey });
    edgesByStart.set(key, list);
  };
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && mask[y * w + x] === 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) addEdge(x, y, x + 1, y); // top edge -> right
      if (!inside(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1); // right edge -> down
      if (!inside(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1); // bottom edge -> left
      if (!inside(x - 1, y)) addEdge(x, y + 1, x, y); // left edge -> up
    }
  }

  const loops: Pt[][] = [];
  for (const [startKey, list] of edgesByStart) {
    while (list.length > 0) {
      const first = list.pop()!;
      const poly: Pt[] = [[first.sx, first.sy]];
      let cx = first.ex;
      let cy = first.ey;
      let px = first.sx;
      let py = first.sy;
      let guard = 0;
      const limit = w * h * 4 + 16;

      while ((cx !== first.sx || cy !== first.sy) && guard++ < limit) {
        const nextList = edgesByStart.get(`${cx},${cy}`);
        if (!nextList || nextList.length === 0) break;
        // Prefer turn to keep outer/inner boundary separated on kissing corners
        let pickIdx = 0;
        if (nextList.length > 1) {
          const dx = cx - px;
          const dy = cy - py;
          let bestCross = -Infinity;
          for (let k = 0; k < nextList.length; k++) {
            const e = nextList[k]!;
            const ndx = e.ex - e.sx;
            const ndy = e.ey - e.sy;
            const score = dx * ndy - dy * ndx;
            if (score > bestCross) {
              bestCross = score;
              pickIdx = k;
            }
          }
        }
        const next = nextList.splice(pickIdx, 1)[0]!;
        poly.push([next.sx, next.sy]);
        px = cx;
        py = cy;
        cx = next.ex;
        cy = next.ey;
      }

      if (poly.length >= 4) {
        // Compress collinear straight runs first
        const compact: Pt[] = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[(i - 1 + poly.length) % poly.length]!;
          const b = poly[i]!;
          const c = poly[(i + 1) % poly.length]!;
          if ((b[0] - a[0]) * (c[1] - b[1]) !== (b[1] - a[1]) * (c[0] - b[0])) {
            compact.push(b);
          }
        }
        if (compact.length >= 3) loops.push(compact);
      }
      if (startKey && list.length === 0) break;
    }
  }
  return loops;
}

/**
 * Traces PNG buffers or RGBA grids into layered, smooth Cubic Bezier SVGs
 * using VTracer-inspired color clustering, speckle absorption, stacked regions & curve fitting.
 */
export function vectorizeRasterToSvg(
  input: { pngBuffer?: Buffer; width?: number; height?: number; rgba?: Uint8Array | Uint8ClampedArray },
  config: RasterVectorizeConfig = {},
): VectorizedSvgResult {
  const preset = config.preset ?? "illustration";
  const colorPrecision = clamp(config.colorPrecision ?? (preset === "photo" ? 6 : preset === "bw" ? 1 : 5), 1, 8);
  const filterSpeckle = Math.max(0, config.filterSpeckle ?? (preset === "photo" ? 3 : 2));
  const maxColors = clamp(config.maxColors ?? (preset === "bw" ? 2 : preset === "logo" ? 6 : 10), 2, 24);
  const cornerThresholdDeg = clamp(config.cornerThresholdDeg ?? (preset === "photo" ? 110 : 62), 5, 180);
  const simplifyTolerance = Math.max(0.2, config.simplifyTolerance ?? (preset === "logo" ? 0.85 : 1.15));
  const pathPrecision = clamp(config.pathPrecision ?? 2, 0, 4);
  const hierarchical = config.hierarchical ?? "stacked";
  const scale = Math.max(0.1, config.scale ?? 1);

  const decoded = input.pngBuffer
    ? decodePngBuffer(input.pngBuffer)
    : (() => {
        if (!input.width || !input.height || !input.rgba) {
          throw new Error("Provide either pngBuffer or { width, height, rgba }.");
        }
        return { width: input.width, height: input.height, rgba: new Uint8Array(input.rgba) };
      })();

  const { width, height, rgba } = decoded;
  const totalPixels = width * height;
  const qShift = 8 - colorPrecision;
  const binCounts = new Map<string, { rSum: number; gSum: number; bSum: number; count: number }>();
  const pixelKeys = new Array<string>(totalPixels);
  const opaqueMask = new Uint8Array(totalPixels);

  const customPaletteRgb = config.palette?.length ? config.palette.map((hex) => ({ hex, rgb: parseHexRgb(hex) })) : null;

  for (let i = 0; i < totalPixels; i++) {
    const a = rgba[i * 4 + 3] ?? 255;
    if (a < 96) {
      pixelKeys[i] = "";
      continue;
    }
    opaqueMask[i] = 1;
    let r = rgba[i * 4] ?? 0;
    let g = rgba[i * 4 + 1] ?? 0;
    let b = rgba[i * 4 + 2] ?? 0;

    if (preset === "bw") {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const bw = lum >= 128 ? 255 : 0;
      r = g = b = bw;
    }

    let key: string;
    if (customPaletteRgb) {
      let bestHex = customPaletteRgb[0]!.hex;
      let bestDist = Infinity;
      for (const cand of customPaletteRgb) {
        const d = (r - cand.rgb[0]) ** 2 + (g - cand.rgb[1]) ** 2 + (b - cand.rgb[2]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bestHex = cand.hex;
        }
      }
      key = bestHex;
      const prev = binCounts.get(key) ?? { rSum: 0, gSum: 0, bSum: 0, count: 0 };
      prev.rSum += parseHexRgb(bestHex)[0];
      prev.gSum += parseHexRgb(bestHex)[1];
      prev.bSum += parseHexRgb(bestHex)[2];
      prev.count++;
      binCounts.set(key, prev);
    } else {
      const qr = (r >> qShift) << qShift;
      const qg = (g >> qShift) << qShift;
      const qb = (b >> qShift) << qShift;
      key = `${qr},${qg},${qb}`;
      const prev = binCounts.get(key) ?? { rSum: 0, gSum: 0, bSum: 0, count: 0 };
      prev.rSum += r;
      prev.gSum += g;
      prev.bSum += b;
      prev.count++;
      binCounts.set(key, prev);
    }
    pixelKeys[i] = key;
  }

  // Merge least-frequent bins into nearest palette cluster when exceeding maxColors
  const sortedBins = Array.from(binCounts.entries()).sort((a, b) => b[1].count - a[1].count);
  const topBins = sortedBins.slice(0, maxColors).map(([key, stats]) => ({
    key,
    hex: customPaletteRgb
      ? key
      : rgbToHex(stats.rSum / stats.count, stats.gSum / stats.count, stats.bSum / stats.count),
    rgb: customPaletteRgb
      ? parseHexRgb(key)
      : ([stats.rSum / stats.count, stats.gSum / stats.count, stats.bSum / stats.count] as [number, number, number]),
    count: stats.count,
  }));

  const labelIdx = new Int16Array(totalPixels).fill(-1);
  if (topBins.length > 0) {
    const keyToLabel = new Map<string, number>();
    topBins.forEach((b, idx) => keyToLabel.set(b.key, idx));
    for (let i = 0; i < totalPixels; i++) {
      if (!opaqueMask[i]) continue;
      const k = pixelKeys[i]!;
      const direct = keyToLabel.get(k);
      if (direct !== undefined) {
        labelIdx[i] = direct;
      } else {
        const r = rgba[i * 4] ?? 0;
        const g = rgba[i * 4 + 1] ?? 0;
        const b = rgba[i * 4 + 2] ?? 0;
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let idx = 0; idx < topBins.length; idx++) {
          const ref = topBins[idx]!.rgb;
          const d = (r - ref[0]) ** 2 + (g - ref[1]) ** 2 + (b - ref[2]) ** 2;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = idx;
          }
        }
        labelIdx[i] = bestIdx;
        topBins[bestIdx]!.count++;
      }
    }
  }

  // Speckle removal: absorb small connected components below minArea pixels
  let specklesFiltered = 0;
  const minArea = filterSpeckle * filterSpeckle;
  if (minArea > 1 && topBins.length > 1) {
    const visited = new Uint8Array(totalPixels);
    const queue = new Int32Array(totalPixels);
    for (let i = 0; i < totalPixels; i++) {
      if (visited[i] || labelIdx[i]! < 0) continue;
      const targetColor = labelIdx[i]!;
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = 1;
      const neighbors = new Map<number, number>();

      while (head < tail) {
        const p = queue[head++]!;
        const x = p % width;
        const y = (p - x) / width;
        const checkN = (nx: number, ny: number) => {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) return;
          const np = ny * width + nx;
          const nl = labelIdx[np]!;
          if (nl === targetColor) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else if (nl >= 0) {
            neighbors.set(nl, (neighbors.get(nl) ?? 0) + 1);
          }
        };
        checkN(x + 1, y);
        checkN(x - 1, y);
        checkN(x, y + 1);
        checkN(x, y - 1);
      }

      if (tail < minArea && neighbors.size > 0) {
        let bestNeighbor = targetColor;
        let bestHits = -1;
        for (const [nl, hits] of neighbors) {
          if (hits > bestHits) {
            bestHits = hits;
            bestNeighbor = nl;
          }
        }
        for (let k = 0; k < tail; k++) labelIdx[queue[k]!] = bestNeighbor;
        specklesFiltered++;
      }
    }
  }

  // Render from largest area background color up to smallest foreground accents (gap-free painter stacking)
  const renderOrder = topBins
    .map((b, idx) => ({ ...b, idx }))
    .sort((a, b) => b.count - a.count);

  const layersMarkup: string[] = [];
  let pathCount = 0;
  let vertexCount = 0;
  const usedPalette: string[] = [];

  for (let orderPos = 0; orderPos < renderOrder.length; orderPos++) {
    const color = renderOrder[orderPos]!;
    const mask = new Uint8Array(totalPixels);
    let activeCount = 0;
    for (let i = 0; i < totalPixels; i++) {
      if (labelIdx[i] === color.idx) {
        mask[i] = 1;
        activeCount++;
      }
    }
    if (activeCount === 0) continue;

    // Stacked mode gently fills interior foreground holes owned by later layers to eliminate white seams
    if (hierarchical === "stacked" && orderPos < renderOrder.length - 1) {
      const laterSet = new Set(renderOrder.slice(orderPos + 1).map((x) => x.idx));
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const p = y * width + x;
          if (mask[p] === 0 && laterSet.has(labelIdx[p]!)) {
            if (mask[p - 1] || mask[p + 1] || mask[p - width] || mask[p + width]) {
              mask[p] = 1;
            }
          }
        }
      }
    }

    const contours = traceMaskContours(mask, width, height);
    const dParts: string[] = [];
    for (const poly of contours) {
      const simplified = dpSimplify(poly, simplifyTolerance);
      if (simplified.length < 3) continue;
      const fitted = fitPolygonToCubicPath(simplified, cornerThresholdDeg, pathPrecision, scale);
      if (fitted.d) {
        dParts.push(fitted.d);
        vertexCount += fitted.vertices;
        pathCount++;
      }
    }

    if (dParts.length > 0) {
      usedPalette.push(color.hex);
      layersMarkup.push(
        `<g data-color-layer="${orderPos}" data-color="${color.hex}" fill="${color.hex}" fill-rule="evenodd"><path d="${dParts.join(" ")}"/></g>`,
      );
    }
  }

  const vw = round(width * scale, pathPrecision);
  const vh = round(height * scale, pathPrecision);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}" role="img" aria-label="Vectorized SVG artwork">`,
    sanitizeSvgFragment(layersMarkup.join("")),
    `</svg>`,
  ].join("");

  return {
    svg,
    width: vw,
    height: vh,
    palette: usedPalette,
    layerCount: layersMarkup.length,
    pathCount,
    vertexCount,
    specklesFiltered,
    configUsed: {
      preset,
      colorPrecision,
      filterSpeckle,
      maxColors,
      cornerThresholdDeg,
      simplifyTolerance,
      pathPrecision,
      hierarchical,
      scale,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Layered Vector Illustration Generator (Recraft / OmniSVG / StarVector Style)
// ---------------------------------------------------------------------------

export interface VectorIllustrationRequest {
  prompt: string;
  styleId?: VectorArtStyleId | string;
  aspectRatio?: "1:1" | "16:9" | "4:5" | "9:16" | "4:3";
  palette?: string[];
  complexity?: "minimal" | "balanced" | "rich";
  subjectKind?:
    | "auto"
    | "character"
    | "mascot"
    | "editorial-scene"
    | "icon-grid"
    | "botanical"
    | "architecture"
    | "abstract"
    | "landscape"
    | "badge-scene"
    | "isometric";
  titleText?: string;
  gridCount?: number;
  uid?: string;
}

export interface VectorIllustrationArtifact {
  id: string;
  prompt: string;
  style: VectorArtStyleSpec;
  aspectRatio: string;
  dimensions: { width: number; height: number };
  palette: [string, string, string, string, string];
  layers: string[];
  svg: string;
  parity: VectorCraftParityReport;
  recraftEquivalent: {
    style: string;
    substyle: string;
    prompt: string;
    controls: { colors: string[] };
  };
}

function wobbleSvgPaths(markup: string, rnd: () => number, amplitude: number): string {
  if (amplitude <= 0.01) return markup;
  return markup.replace(/\bd="([^"]+)"/g, (_, d: string) => {
    const jittered = d.replace(/([MLCQST])\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g, (__, cmd, xs, ys) => {
      const dx = cmd === "M" ? 0 : (rnd() - 0.5) * amplitude;
      const dy = cmd === "M" ? 0 : (rnd() - 0.5) * amplitude;
      return `${cmd}${round(Number(xs) + dx, 1)} ${round(Number(ys) + dy, 1)}`;
    });
    return `d="${jittered}"`;
  });
}

function buildArtisticDefs(
  uid: string,
  style: VectorArtStyleSpec,
  palette: [string, string, string, string, string],
): { defs: string; overlayMarkup: string; extraAttr: string } {
  const [bg, c1, c2, c3, ink] = palette;
  const grainFilter =
    style.textureGrain > 0.05
      ? `<filter id="${uid}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="${round(style.textureGrain * 0.24, 3)}"/></feComponentTransfer></filter>`
      : "";
  const hatchPattern =
    style.id === "engraving_color" || style.id === "linocut_monochrome" || style.id === "ukiyoe_woodblock"
      ? `<pattern id="${uid}-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="8" stroke="${ink}" stroke-opacity="0.22" stroke-width="1.2"/></pattern>`
      : "";
  const risoDots =
    style.id === "grain_risograph"
      ? `<pattern id="${uid}-riso" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4" fill="${c2}" fill-opacity="0.22"/><circle cx="8" cy="8" r="1.1" fill="${c1}" fill-opacity="0.18"/></pattern>`
      : "";
  const softShadow =
    style.id === "handmade_3d_felt"
      ? `<filter id="${uid}-soft3d" x="-15%" y="-15%" width="130%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="${ink}" flood-opacity="0.3"/></filter>`
      : "";

  const defs = `<defs><linearGradient id="${uid}-sky" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${bg}"/><stop offset="100%" stop-color="${c2}" stop-opacity="0.2"/></linearGradient><radialGradient id="${uid}-glow" cx="50%" cy="40%" r="58%"><stop offset="0%" stop-color="${c3}" stop-opacity="0.48"/><stop offset="100%" stop-color="${bg}" stop-opacity="0"/></radialGradient>${grainFilter}${hatchPattern}${risoDots}${softShadow}</defs>`;

  const overlays: string[] = [];
  if (hatchPattern) {
    overlays.push(`<rect width="100%" height="100%" fill="url(#${uid}-hatch)" opacity="0.55" pointer-events="none"/>`);
  }
  if (risoDots) {
    overlays.push(`<rect width="100%" height="100%" fill="url(#${uid}-riso)" opacity="0.7" pointer-events="none"/>`);
  }
  if (grainFilter) {
    overlays.push(`<rect width="100%" height="100%" filter="url(#${uid}-grain)" pointer-events="none"/>`);
  }
  const extraAttr = style.id === "pixel_art" ? ' shape-rendering="crispEdges"' : "";
  return { defs, overlayMarkup: overlays.join(""), extraAttr };
}

function inferSubjectKind(
  prompt: string,
  explicit?: string,
): Exclude<VectorIllustrationRequest["subjectKind"], undefined | "auto"> {
  if (explicit && explicit !== "auto") {
    return explicit as Exclude<VectorIllustrationRequest["subjectKind"], undefined | "auto">;
  }
  const p = prompt.toLowerCase();
  if (/\b(grid|icon set|sticker sheet|collection of \d+|icons|4x3|3x3)\b/.test(p)) return "icon-grid";
  if (
    /\b(fox|cat|cats|owl|bear|astronaut|robot|barista|wizard|chef|character|mascot|girl|boy|woman|man|person|portrait|bird|dragon|whale|dog)\b/.test(
      p,
    )
  ) {
    return "character";
  }
  if (/\b(cafe|coffee shop|kitchen|studio|bedroom|street|shop|library|bookstore|ramen|noodle)\b/.test(p)) {
    return "editorial-scene";
  }
  if (/\b(flower|plant|leaf|peony|botanical|forest|tree|garden|bloom|petal|monstera|cactus)\b/.test(p)) {
    return "botanical";
  }
  if (/\b(isometric|server|cloud|node|diagram|architecture|datacenter|chip|hardware|cube)\b/.test(p)) {
    return "isometric";
  }
  if (/\b(mountain|sunset|sunrise|city|skyline|landscape|ocean|wave|desert|moon|sun)\b/.test(p)) return "landscape";
  if (/\b(badge|emblem|poster|planet|sticker|stamp|crest|retro|eco)\b/.test(p)) return "badge-scene";
  if (/\b(building|arch|house|tower|bridge|temple|storefront)\b/.test(p)) return "architecture";
  return "abstract";
}

function renderArticulatedCharacterScene(params: {
  prompt: string;
  cx: number;
  cy: number;
  width: number;
  height: number;
  minDim: number;
  palette: [string, string, string, string, string];
  stroke: string;
  uid: string;
  soft3d: boolean;
}): { midground: string; hero: string; foreground: string } {
  const { prompt, cx, cy, width, height, minDim, palette, stroke, uid, soft3d } = params;
  const [bg, c1, c2, c3, ink] = palette;
  const p = prompt.toLowerCase();
  const isSpace = /\b(astronaut|space|planet|moon|star|rocket|helmet|cosmos)\b/.test(p);
  const isCafe = /\b(coffee|latte|barista|cafe|cup|tea|mug)\b/.test(p);
  const isFox = /\b(fox|kitsune)\b/.test(p);
  const isOwl = /\b(owl|bird)\b/.test(p);
  const isRobot = /\b(robot|bot|android|mech)\b/.test(p);
  const isCat = /\b(cat|kitten|tabby)\b/.test(p);
  const isMultiCats = /\b(three|3)\s+cats?\b/.test(p);

  const filterAttr = soft3d ? ` filter="url(#${uid}-soft3d)"` : "";

  if (isMultiCats) {
    const sillY = cy + minDim * 0.16;
    const cat = (x: number, bodyFill: string, eyeFill: string, scale = 1) => {
      const r = minDim * 0.085 * scale;
      return [
        `<path d="M${round(x + r * 0.7)} ${round(sillY)} C${round(x + r * 1.45)} ${round(sillY - r * 0.1)} ${round(x + r * 1.55)} ${round(sillY - r * 1.1)} ${round(x + r * 1.1)} ${round(sillY - r * 1.25)}" fill="none" stroke="${bodyFill}" stroke-width="${round(r * 0.22)}" stroke-linecap="round"/>`,
        `<path d="M${round(x - r * 0.8)} ${round(sillY)} C${round(x - r * 0.9)} ${round(sillY - r * 1.3)} ${round(x - r * 0.4)} ${round(sillY - r * 1.75)} ${round(x)} ${round(sillY - r * 1.75)} C${round(x + r * 0.4)} ${round(sillY - r * 1.75)} ${round(x + r * 0.9)} ${round(sillY - r * 1.3)} ${round(x + r * 0.8)} ${round(sillY)} Z" fill="${bodyFill}" ${stroke}/>`,
        `<polygon points="${round(x - r * 0.62)},${round(sillY - r * 2.1)} ${round(x - r * 0.56)},${round(sillY - r * 2.7)} ${round(x - r * 0.16)},${round(sillY - r * 2.28)}" fill="${bodyFill}" ${stroke}/>`,
        `<polygon points="${round(x + r * 0.62)},${round(sillY - r * 2.1)} ${round(x + r * 0.56)},${round(sillY - r * 2.7)} ${round(x + r * 0.16)},${round(sillY - r * 2.28)}" fill="${bodyFill}" ${stroke}/>`,
        `<circle cx="${round(x)}" cy="${round(sillY - r * 1.95)}" r="${round(r * 0.68)}" fill="${bodyFill}" ${stroke}/>`,
        `<circle cx="${round(x - r * 0.24)}" cy="${round(sillY - r * 2.02)}" r="${round(r * 0.1)}" fill="${eyeFill}"/>`,
        `<circle cx="${round(x + r * 0.24)}" cy="${round(sillY - r * 2.02)}" r="${round(r * 0.1)}" fill="${eyeFill}"/>`,
      ].join("");
    };
    const midground = `<g id="layer-midground" data-semantic-layer="window-frame"><rect x="${round(cx - minDim * 0.38)}" y="${round(height * 0.14)}" width="${round(minDim * 0.76)}" height="${round(minDim * 0.56)}" rx="18" fill="${c3}" fill-opacity="0.28" ${stroke}/><rect x="${round(cx - minDim * 0.43)}" y="${round(sillY)}" width="${round(minDim * 0.86)}" height="${round(minDim * 0.08)}" rx="10" fill="${c2}" ${stroke}/></g>`;
    const hero = `<g id="layer-subject" data-semantic-layer="characters"${filterAttr}>${cat(cx - minDim * 0.22, ink, "#10b981", 0.96)}${cat(cx, c1, "#facc15", 1.04)}${cat(cx + minDim * 0.22, bg === "#ffffff" ? c3 : "#f8fafc", "#38bdf8", 0.94)}</g>`;
    const foreground = `<g id="layer-foreground" data-semantic-layer="sunbeams"><polygon points="${round(cx - minDim * 0.3)},${round(height * 0.14)} ${round(cx + minDim * 0.08)},${round(height * 0.14)} ${round(cx + minDim * 0.35)},${round(sillY)} ${round(cx - minDim * 0.08)},${round(sillY)}" fill="${c3}" fill-opacity="0.16"/></g>`;
    return { midground, hero, foreground };
  }

  const headY = cy - minDim * 0.1;
  const headR = minDim * 0.14;
  const bodyTop = headY + headR * 0.72;
  const bodyBottom = cy + minDim * 0.28;

  const envMarkup: string[] = [];
  if (isSpace) {
    envMarkup.push(
      `<circle cx="${round(width * 0.22)}" cy="${round(height * 0.24)}" r="${round(minDim * 0.09)}" fill="${c3}" ${stroke}/>`,
      `<ellipse cx="${round(width * 0.22)}" cy="${round(height * 0.24)}" rx="${round(minDim * 0.15)}" ry="${round(minDim * 0.032)}" transform="rotate(-18 ${round(width * 0.22)} ${round(height * 0.24)})" fill="none" stroke="${c1}" stroke-width="4"/>`,
      `<circle cx="${round(width * 0.78)}" cy="${round(height * 0.22)}" r="5" fill="${c3}"/><circle cx="${round(width * 0.83)}" cy="${round(height * 0.34)}" r="3.5" fill="${c1}"/>`,
    );
  } else {
    envMarkup.push(
      `<path d="M0 ${round(bodyBottom)} Q${round(width * 0.28)} ${round(bodyBottom - minDim * 0.08)} ${round(width * 0.6)} ${round(bodyBottom - minDim * 0.02)} T${width} ${round(bodyBottom - minDim * 0.04)} L${width} ${height} L0 ${height} Z" fill="${c2}" ${stroke}/>`,
      `<circle cx="${round(width * 0.77)}" cy="${round(height * 0.24)}" r="${round(minDim * 0.11)}" fill="${c3}" ${stroke}/>`,
    );
  }

  const tail =
    isFox || isCat
      ? `<path d="M${round(cx + headR * 0.7)} ${round(bodyBottom - minDim * 0.04)} C${round(cx + headR * 2.1)} ${round(bodyBottom - minDim * 0.05)} ${round(cx + headR * 2.25)} ${round(bodyBottom - minDim * 0.22)} ${round(cx + headR * 1.45)} ${round(bodyBottom - minDim * 0.24)}" fill="${c1}" ${stroke}/>`
      : "";

  const torso = `<path d="M${round(cx - headR * 0.95)} ${round(bodyBottom)} C${round(cx - headR * 1.05)} ${round(bodyTop + minDim * 0.02)} ${round(cx - headR * 0.65)} ${round(bodyTop)} ${round(cx)} ${round(bodyTop)} C${round(cx + headR * 0.65)} ${round(bodyTop)} ${round(cx + headR * 1.05)} ${round(bodyTop + minDim * 0.02)} ${round(cx + headR * 0.95)} ${round(bodyBottom)} Z" fill="${isSpace ? c3 : c2}" ${stroke}/>`;
  const celShadow = `<path d="M${round(cx)} ${round(bodyTop)} C${round(cx + headR * 0.65)} ${round(bodyTop)} ${round(cx + headR * 1.05)} ${round(bodyTop + minDim * 0.02)} ${round(cx + headR * 0.95)} ${round(bodyBottom)} L${round(cx)} ${round(bodyBottom)} Z" fill="${ink}" fill-opacity="0.14"/>`;

  const ears = isFox || isCat
    ? `<polygon points="${round(cx - headR * 0.85)},${round(headY - headR * 0.3)} ${round(cx - headR * 0.75)},${round(headY - headR * 1.38)} ${round(cx - headR * 0.12)},${round(headY - headR * 0.82)}" fill="${c1}" ${stroke}/><polygon points="${round(cx + headR * 0.85)},${round(headY - headR * 0.3)} ${round(cx + headR * 0.75)},${round(headY - headR * 1.38)} ${round(cx + headR * 0.12)},${round(headY - headR * 0.82)}" fill="${c1}" ${stroke}/>`
    : isOwl
      ? `<polygon points="${round(cx - headR * 0.8)},${round(headY - headR * 0.6)} ${round(cx - headR * 1.05)},${round(headY - headR * 1.15)} ${round(cx - headR * 0.3)},${round(headY - headR * 0.92)}" fill="${c2}" ${stroke}/><polygon points="${round(cx + headR * 0.8)},${round(headY - headR * 0.6)} ${round(cx + headR * 1.05)},${round(headY - headR * 1.15)} ${round(cx + headR * 0.3)},${round(headY - headR * 0.92)}" fill="${c2}" ${stroke}/>`
      : isRobot
        ? `<line x1="${round(cx)}" y1="${round(headY - headR * 0.9)}" x2="${round(cx)}" y2="${round(headY - headR * 1.45)}" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><circle cx="${round(cx)}" cy="${round(headY - headR * 1.5)}" r="10" fill="${c3}" ${stroke}/>`
        : "";

  const head = isRobot
    ? `<rect x="${round(cx - headR)}" y="${round(headY - headR * 0.85)}" width="${round(headR * 2)}" height="${round(headR * 1.6)}" rx="${round(headR * 0.32)}" fill="${c1}" ${stroke}/>`
    : `<circle cx="${round(cx)}" cy="${round(headY)}" r="${round(headR)}" fill="${c1}" ${stroke}/>`;

  const snoutAndEyes = isFox
    ? `<path d="M${round(cx - headR * 0.82)} ${round(headY + headR * 0.15)} Q${round(cx)} ${round(headY + headR * 0.95)} ${round(cx + headR * 0.82)} ${round(headY + headR * 0.15)} Q${round(cx)} ${round(headY + headR * 1.05)} ${round(cx)} ${round(headY + headR * 0.95)} Z" fill="${c3}"/><circle cx="${round(cx - headR * 0.34)}" cy="${round(headY - headR * 0.08)}" r="7" fill="${ink}"/><circle cx="${round(cx + headR * 0.34)}" cy="${round(headY - headR * 0.08)}" r="7" fill="${ink}"/><circle cx="${round(cx)}" cy="${round(headY + headR * 0.44)}" r="8" fill="${ink}"/>`
    : isOwl
      ? `<circle cx="${round(cx - headR * 0.35)}" cy="${round(headY - headR * 0.05)}" r="${round(headR * 0.34)}" fill="${c3}" ${stroke}/><circle cx="${round(cx + headR * 0.35)}" cy="${round(headY - headR * 0.05)}" r="${round(headR * 0.34)}" fill="${c3}" ${stroke}/><circle cx="${round(cx - headR * 0.35)}" cy="${round(headY - headR * 0.05)}" r="7" fill="${ink}"/><circle cx="${round(cx + headR * 0.35)}" cy="${round(headY - headR * 0.05)}" r="7" fill="${ink}"/><polygon points="${round(cx - 10)},${round(headY + headR * 0.18)} ${round(cx + 10)},${round(headY + headR * 0.18)} ${round(cx)},${round(headY + headR * 0.48)}" fill="${c2}" ${stroke}/>`
      : `<circle cx="${round(cx - headR * 0.34)}" cy="${round(headY - headR * 0.06)}" r="7.5" fill="${ink}"/><circle cx="${round(cx + headR * 0.34)}" cy="${round(headY - headR * 0.06)}" r="7.5" fill="${ink}"/><path d="M${round(cx - headR * 0.22)} ${round(headY + headR * 0.28)} Q${round(cx)} ${round(headY + headR * 0.48)} ${round(cx + headR * 0.22)} ${round(headY + headR * 0.28)}" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`;

  const helmet = isSpace
    ? `<circle cx="${round(cx)}" cy="${round(headY)}" r="${round(headR * 1.38)}" fill="${c3}" fill-opacity="0.22" stroke="${c3}" stroke-width="5"/><path d="M${round(cx - headR * 0.9)} ${round(headY - headR * 0.72)} A${round(headR * 1.15)} ${round(headR * 1.15)} 0 0 1 ${round(cx - headR * 0.15)} ${round(headY - headR * 1.15)}" fill="none" stroke="#ffffff" stroke-opacity="0.7" stroke-width="5" stroke-linecap="round"/>`
    : "";

  const scarf = `<rect x="${round(cx - headR * 0.65)}" y="${round(bodyTop - 10)}" width="${round(headR * 1.3)}" height="22" rx="11" fill="${c3}" ${stroke}/>`;

  const prop = isCafe
    ? `<rect x="${round(cx + headR * 0.75)}" y="${round(bodyTop + minDim * 0.08)}" width="${round(headR * 0.56)}" height="${round(headR * 0.62)}" rx="8" fill="${c3}" ${stroke}/><path d="M${round(cx + headR * 0.92)} ${round(bodyTop + minDim * 0.04)} C${round(cx + headR * 0.85)} ${round(bodyTop)} ${round(cx + headR * 1.12)} ${round(bodyTop - 12)} ${round(cx + headR * 1.02)} ${round(bodyTop - 24)}" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`
    : `<circle cx="${round(cx + headR * 1.08)}" cy="${round(bodyTop + minDim * 0.11)}" r="${round(headR * 0.34)}" fill="${c3}" ${stroke}/>`;

  return {
    midground: `<g id="layer-midground" data-semantic-layer="environment">${envMarkup.join("")}</g>`,
    hero: `<g id="layer-subject" data-semantic-layer="character"${filterAttr}>${tail}${torso}${celShadow}${ears}${head}${snoutAndEyes}${scarf}${helmet}</g>`,
    foreground: `<g id="layer-foreground" data-semantic-layer="props">${prop}</g>`,
  };
}

function dimsForAspectRatio(aspectRatio: VectorIllustrationRequest["aspectRatio"]): { width: number; height: number } {
  switch (aspectRatio) {
    case "16:9":
      return { width: 960, height: 540 };
    case "4:5":
      return { width: 640, height: 800 };
    case "9:16":
      return { width: 540, height: 960 };
    case "4:3":
      return { width: 800, height: 600 };
    case "1:1":
    default:
      return { width: 800, height: 800 };
  }
}

export function craftVectorIllustration(req: VectorIllustrationRequest): VectorIllustrationArtifact {
  const prompt = (req.prompt || "Modern editorial geometric landscape").trim();
  const style = findVectorArtStyle(req.styleId || "editorial_bold_blocking");
  const aspectRatio = req.aspectRatio ?? "1:1";
  const { width, height } = dimsForAspectRatio(aspectRatio);
  const cx = width / 2;
  const cy = height / 2;
  const minDim = Math.min(width, height);
  const palette: [string, string, string, string, string] = [
    req.palette?.[0] ?? style.palette[0],
    req.palette?.[1] ?? style.palette[1],
    req.palette?.[2] ?? style.palette[2],
    req.palette?.[3] ?? style.palette[3],
    req.palette?.[4] ?? style.palette[4],
  ];
  const [bg, c1, c2, c3, ink] = palette;
  const rnd = seededRand(`${prompt}|${style.id}|${aspectRatio}`);
  const uid = safeIdToken(req.uid ?? `ill-${Math.round(rnd() * 99999)}`);
  const subject = inferSubjectKind(prompt, req.subjectKind);
  const stroke = style.strokeWidth > 0 ? `stroke="${ink}" stroke-width="${style.strokeWidth}" stroke-linejoin="round" stroke-linecap="round"` : 'stroke="none"';

  const { defs, overlayMarkup, extraAttr } = buildArtisticDefs(uid, style, palette);

  const backdropLayer = `<g id="layer-backdrop" data-semantic-layer="backdrop"><rect width="${width}" height="${height}" fill="${bg}"/><rect width="${width}" height="${height}" fill="url(#${uid}-sky)"/></g>`;
  const atmosphereLayer = `<g id="layer-atmosphere" data-semantic-layer="atmosphere"><circle cx="${round(cx + (rnd() - 0.5) * width * 0.16)}" cy="${round(cy * 0.65)}" r="${round(minDim * 0.36)}" fill="url(#${uid}-glow)"/></g>`;

  let midground = "";
  let hero = "";
  let foreground = "";

  if (subject === "character" || subject === "mascot") {
    const ch = renderArticulatedCharacterScene({
      prompt,
      cx,
      cy,
      width,
      height,
      minDim,
      palette,
      stroke,
      uid,
      soft3d: style.id === "handmade_3d_felt",
    });
    midground = ch.midground;
    hero = ch.hero;
    foreground = ch.foreground;
  } else if (subject === "icon-grid") {
    const count = clamp(req.gridCount ?? (/12/.test(prompt) ? 12 : 9), 4, 12);
    const cols = count === 4 ? 2 : count === 12 ? 4 : 3;
    const rows = Math.ceil(count / cols);
    const pad = minDim * 0.12;
    const cellW = (width - pad * 2) / cols;
    const cellH = (height - pad * 2) / rows;
    const glyphR = Math.min(cellW, cellH) * 0.28;
    const cells: string[] = [];
    for (let idx = 0; idx < count; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const gx = pad + cellW * (col + 0.5);
      const gy = pad + cellH * (row + 0.5);
      const fill = idx % 3 === 0 ? c1 : idx % 3 === 1 ? c2 : c3;
      const shape =
        idx % 4 === 0
          ? `<circle cx="${round(gx)}" cy="${round(gy)}" r="${round(glyphR)}" fill="${fill}" ${stroke}/><circle cx="${round(gx - glyphR * 0.28)}" cy="${round(gy - glyphR * 0.1)}" r="3.5" fill="${ink}"/><circle cx="${round(gx + glyphR * 0.28)}" cy="${round(gy - glyphR * 0.1)}" r="3.5" fill="${ink}"/>`
          : idx % 4 === 1
            ? `<rect x="${round(gx - glyphR)}" y="${round(gy - glyphR * 0.85)}" width="${round(glyphR * 2)}" height="${round(glyphR * 1.7)}" rx="${round(glyphR * 0.35)}" fill="${fill}" ${stroke}/><circle cx="${round(gx - glyphR * 0.26)}" cy="${round(gy - glyphR * 0.08)}" r="3.5" fill="${ink}"/><circle cx="${round(gx + glyphR * 0.26)}" cy="${round(gy - glyphR * 0.08)}" r="3.5" fill="${ink}"/>`
            : idx % 4 === 2
              ? `<path d="M${round(gx)} ${round(gy - glyphR)} L${round(gx + glyphR)} ${round(gy + glyphR * 0.85)} L${round(gx - glyphR)} ${round(gy + glyphR * 0.85)} Z" fill="${fill}" ${stroke}/><circle cx="${round(gx - glyphR * 0.2)}" cy="${round(gy + glyphR * 0.22)}" r="3.2" fill="${ink}"/><circle cx="${round(gx + glyphR * 0.2)}" cy="${round(gy + glyphR * 0.22)}" r="3.2" fill="${ink}"/>`
              : `<path d="M${round(gx)} ${round(gy - glyphR)} L${round(gx + glyphR * 0.9)} ${round(gy)} L${round(gx)} ${round(gy + glyphR)} L${round(gx - glyphR * 0.9)} ${round(gy)} Z" fill="${fill}" ${stroke}/><circle cx="${round(gx - glyphR * 0.24)}" cy="${round(gy)}" r="3.2" fill="${ink}"/><circle cx="${round(gx + glyphR * 0.24)}" cy="${round(gy)}" r="3.2" fill="${ink}"/>`;
      cells.push(`<g data-grid-item="${idx + 1}">${shape}</g>`);
    }
    midground = `<g id="layer-midground" data-semantic-layer="grid-guides"><rect x="${round(pad * 0.7)}" y="${round(pad * 0.7)}" width="${round(width - pad * 1.4)}" height="${round(height - pad * 1.4)}" rx="24" fill="none" stroke="${ink}" stroke-opacity="0.14" stroke-dasharray="6 6"/></g>`;
    hero = `<g id="layer-subject" data-semantic-layer="icon-grid">${cells.join("")}</g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="grid-badges"></g>`;
  } else if (subject === "editorial-scene") {
    const floorY = height * 0.74;
    midground = `<g id="layer-midground" data-semantic-layer="interior"><rect x="${round(width * 0.14)}" y="${round(height * 0.16)}" width="${round(width * 0.72)}" height="${round(floorY - height * 0.16)}" rx="18" fill="${c2}" fill-opacity="0.24" ${stroke}/><rect x="${round(width * 0.22)}" y="${round(height * 0.24)}" width="${round(width * 0.26)}" height="${round(height * 0.28)}" rx="10" fill="${c3}" fill-opacity="0.35" ${stroke}/><line x1="0" y1="${round(floorY)}" x2="${width}" y2="${round(floorY)}" stroke="${ink}" stroke-width="3"/></g>`;
    hero = `<g id="layer-subject" data-semantic-layer="focal-counter"><rect x="${round(cx - minDim * 0.24)}" y="${round(floorY - minDim * 0.16)}" width="${round(minDim * 0.48)}" height="${round(minDim * 0.16)}" rx="8" fill="${c1}" ${stroke}/><rect x="${round(cx - minDim * 0.08)}" y="${round(floorY - minDim * 0.28)}" width="${round(minDim * 0.16)}" height="${round(minDim * 0.12)}" rx="10" fill="${c3}" ${stroke}/><path d="M${round(cx - minDim * 0.02)} ${round(floorY - minDim * 0.31)} Q${round(cx + minDim * 0.04)} ${round(floorY - minDim * 0.38)} ${round(cx)} ${round(floorY - minDim * 0.44)}" fill="none" stroke="${c3}" stroke-width="4" stroke-linecap="round"/></g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="lighting"><circle cx="${round(cx + minDim * 0.22)}" cy="${round(height * 0.24)}" r="${round(minDim * 0.055)}" fill="${c3}" ${stroke}/><line x1="${round(cx + minDim * 0.22)}" y1="0" x2="${round(cx + minDim * 0.22)}" y2="${round(height * 0.185)}" stroke="${ink}" stroke-width="3"/></g>`;
  } else if (subject === "botanical") {
    const petalCount = req.complexity === "minimal" ? 6 : 10;
    const petals: string[] = [];
    for (let i = 0; i < petalCount; i++) {
      const ang = (i / petalCount) * Math.PI * 2 + (rnd() - 0.5) * 0.12;
      const rLen = minDim * (0.28 + (i % 2) * 0.05);
      const px = cx + Math.cos(ang) * rLen * 0.52;
      const py = cy + Math.sin(ang) * rLen * 0.52;
      const rot = round((ang * 180) / Math.PI + 90);
      const col = i % 2 === 0 ? c3 : c1;
      petals.push(
        `<ellipse cx="${round(px)}" cy="${round(py)}" rx="${round(minDim * 0.095)}" ry="${round(rLen * 0.45)}" transform="rotate(${rot} ${round(px)} ${round(py)})" fill="${col}" ${stroke}/>`,
      );
    }
    const leaves = [
      `<path d="M${round(cx)} ${round(cy + minDim * 0.14)} C${round(cx - minDim * 0.24)} ${round(cy + minDim * 0.12)} ${round(cx - minDim * 0.28)} ${round(cy + minDim * 0.34)} ${round(cx)} ${round(cy + minDim * 0.38)} Z" fill="${c2}" ${stroke}/>`,
      `<path d="M${round(cx)} ${round(cy + minDim * 0.14)} C${round(cx + minDim * 0.24)} ${round(cy + minDim * 0.12)} ${round(cx + minDim * 0.28)} ${round(cy + minDim * 0.34)} ${round(cx)} ${round(cy + minDim * 0.38)} Z" fill="${c2}" fill-opacity="0.82" ${stroke}/>`,
    ].join("");
    midground = `<g id="layer-midground" data-semantic-layer="foliage">${leaves}<rect x="${round(cx - 5)}" y="${round(cy + minDim * 0.12)}" width="10" height="${round(minDim * 0.36)}" rx="5" fill="${c2}" ${stroke}/></g>`;
    hero = `<g id="layer-subject" data-semantic-layer="bloom">${petals.join("")}<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(minDim * 0.075)}" fill="${c1}" ${stroke}/></g>`;
    const dots = Array.from({ length: 7 }, (_, idx) => {
      const a = (idx / 7) * Math.PI * 2;
      const dr = minDim * 0.036;
      return `<circle cx="${round(cx + Math.cos(a) * dr)}" cy="${round(cy + Math.sin(a) * dr)}" r="4.5" fill="${c3}"/>`;
    }).join("");
    foreground = `<g id="layer-foreground" data-semantic-layer="stamen">${dots}</g>`;
  } else if (subject === "isometric") {
    const isoCube = (x: number, y: number, s: number, h: number, topCol: string, leftCol: string, rightCol: string) => {
      const dx = s * 0.866;
      const dy = s * 0.5;
      const top = `M${round(x)} ${round(y - h)} L${round(x + dx)} ${round(y + dy - h)} L${round(x)} ${round(y + 2 * dy - h)} L${round(x - dx)} ${round(y + dy - h)} Z`;
      const left = `M${round(x - dx)} ${round(y + dy - h)} L${round(x)} ${round(y + 2 * dy - h)} L${round(x)} ${round(y + 2 * dy)} L${round(x - dx)} ${round(y + dy)} Z`;
      const right = `M${round(x + dx)} ${round(y + dy - h)} L${round(x)} ${round(y + 2 * dy - h)} L${round(x)} ${round(y + 2 * dy)} L${round(x + dx)} ${round(y + dy)} Z`;
      return `<path d="${top}" fill="${topCol}" ${stroke}/><path d="${left}" fill="${leftCol}" ${stroke}/><path d="${right}" fill="${rightCol}" ${stroke}/>`;
    };
    const s = minDim * 0.15;
    midground = `<g id="layer-midground" data-semantic-layer="iso-grid">${isoCube(cx, cy + minDim * 0.04, s * 1.45, minDim * 0.08, c3, c2, c1)}</g>`;
    hero = `<g id="layer-subject" data-semantic-layer="iso-nodes">${isoCube(cx, cy - minDim * 0.07, s, minDim * 0.16, c1, c2, ink)}${isoCube(cx - minDim * 0.21, cy + minDim * 0.04, s * 0.72, minDim * 0.11, c2, c1, c3)}${isoCube(cx + minDim * 0.21, cy + minDim * 0.04, s * 0.72, minDim * 0.11, c3, c1, c2)}</g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="connectors"><path d="M${round(cx - minDim * 0.21)} ${round(cy - minDim * 0.04)} L${round(cx)} ${round(cy - minDim * 0.14)} L${round(cx + minDim * 0.21)} ${round(cy - minDim * 0.04)}" fill="none" stroke="${c3}" stroke-width="3" stroke-dasharray="6 6"/></g>`;
  } else if (subject === "landscape" || subject === "architecture") {
    const horizon = height * 0.62;
    const sunR = minDim * 0.16;
    const sunX = cx + (rnd() - 0.5) * width * 0.24;
    const sunY = horizon - sunR * 0.7;
    const ridge1 = `M0 ${round(horizon)} Q${round(width * 0.28)} ${round(horizon - minDim * 0.22)} ${round(width * 0.55)} ${round(horizon - minDim * 0.04)} T${width} ${round(horizon - minDim * 0.12)} L${width} ${height} L0 ${height} Z`;
    const ridge2 = `M0 ${round(horizon + minDim * 0.09)} Q${round(width * 0.34)} ${round(horizon - minDim * 0.05)} ${round(width * 0.68)} ${round(horizon + minDim * 0.1)} T${width} ${round(horizon + minDim * 0.03)} L${width} ${height} L0 ${height} Z`;
    midground = `<g id="layer-midground" data-semantic-layer="celestial-horizon"><circle cx="${round(sunX)}" cy="${round(sunY)}" r="${round(sunR)}" fill="${c3}" ${stroke}/><path d="${ridge1}" fill="${c2}" ${stroke}/></g>`;
    const building =
      subject === "architecture"
        ? `<rect x="${round(cx - minDim * 0.14)}" y="${round(horizon - minDim * 0.22)}" width="${round(minDim * 0.28)}" height="${round(minDim * 0.26)}" rx="10" fill="${c1}" ${stroke}/><path d="M${round(cx - minDim * 0.17)} ${round(horizon - minDim * 0.22)} L${round(cx)} ${round(horizon - minDim * 0.34)} L${round(cx + minDim * 0.17)} ${round(horizon - minDim * 0.22)} Z" fill="${c3}" ${stroke}/><rect x="${round(cx - minDim * 0.04)}" y="${round(horizon - minDim * 0.09)}" width="${round(minDim * 0.08)}" height="${round(minDim * 0.13)}" rx="24" fill="${bg}" ${stroke}/>`
        : `<path d="M${round(cx - minDim * 0.18)} ${round(horizon + minDim * 0.14)} Q${round(cx)} ${round(horizon + minDim * 0.02)} ${round(cx + minDim * 0.2)} ${round(horizon + minDim * 0.16)} L${round(cx + minDim * 0.12)} ${height} L${round(cx - minDim * 0.12)} ${height} Z" fill="${c1}" ${stroke}/>`;
    hero = `<g id="layer-subject" data-semantic-layer="focal-mass">${ridge2}${building}</g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="reflections"><ellipse cx="${round(sunX)}" cy="${round(horizon + minDim * 0.22)}" rx="${round(sunR * 0.72)}" ry="${round(minDim * 0.018)}" fill="${c3}" fill-opacity="0.75"/></g>`;
  } else if (subject === "badge-scene") {
    const outerR = minDim * 0.34;
    midground = `<g id="layer-midground" data-semantic-layer="badge-halo"><circle cx="${round(cx)}" cy="${round(cy)}" r="${round(outerR)}" fill="${c2}" ${stroke}/><path d="M${round(cx - outerR * 0.88)} ${round(cy + outerR * 0.12)} A${round(outerR * 0.9)} ${round(outerR * 0.42)} 0 0 1 ${round(cx + outerR * 0.88)} ${round(cy + outerR * 0.12)}" fill="none" stroke="${c3}" stroke-width="${round(minDim * 0.036)}" stroke-linecap="round"/></g>`;
    hero = `<g id="layer-subject" data-semantic-layer="centerpiece"><path d="M${round(cx)} ${round(cy - outerR * 0.62)} C${round(cx + outerR * 0.56)} ${round(cy - outerR * 0.35)} ${round(cx + outerR * 0.52)} ${round(cy + outerR * 0.45)} ${round(cx)} ${round(cy + outerR * 0.62)} C${round(cx - outerR * 0.52)} ${round(cy + outerR * 0.45)} ${round(cx - outerR * 0.56)} ${round(cy - outerR * 0.35)} ${round(cx)} ${round(cy - outerR * 0.62)} Z" fill="${c1}" ${stroke}/></g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="accents"><path d="M${round(cx - outerR * 0.2)} ${round(cy)} L${round(cx)} ${round(cy - outerR * 0.24)} L${round(cx + outerR * 0.2)} ${round(cy)} L${round(cx)} ${round(cy + outerR * 0.24)} Z" fill="${c3}" ${stroke}/></g>`;
  } else {
    // Organic ribbon & architectural abstract composition
    const waveA = `M0 ${round(height * 0.72)} C${round(width * 0.25)} ${round(height * 0.48)} ${round(width * 0.65)} ${round(height * 0.88)} ${width} ${round(height * 0.52)} L${width} ${height} L0 ${height} Z`;
    const ribbon = `M${round(width * 0.12)} ${round(cy + minDim * 0.16)} C${round(cx - minDim * 0.18)} ${round(cy - minDim * 0.34)} ${round(cx + minDim * 0.18)} ${round(cy + minDim * 0.28)} ${round(width * 0.88)} ${round(cy - minDim * 0.16)}`;
    midground = `<g id="layer-midground" data-semantic-layer="planes"><path d="${waveA}" fill="${c2}" ${stroke}/><circle cx="${round(cx - minDim * 0.18)}" cy="${round(cy - minDim * 0.12)}" r="${round(minDim * 0.18)}" fill="${c1}" ${stroke}/></g>`;
    hero = `<g id="layer-subject" data-semantic-layer="ribbon"><path d="${ribbon}" fill="none" stroke="${c3}" stroke-width="${round(minDim * 0.085)}" stroke-linecap="round"/><circle cx="${round(cx + minDim * 0.18)}" cy="${round(cy - minDim * 0.08)}" r="${round(minDim * 0.12)}" fill="${ink}" fill-opacity="0.16"/></g>`;
    foreground = `<g id="layer-foreground" data-semantic-layer="sparks"><circle cx="${round(width * 0.78)}" cy="${round(height * 0.24)}" r="${round(minDim * 0.045)}" fill="${c1}" ${stroke}/><rect x="${round(width * 0.18)}" y="${round(height * 0.2)}" width="${round(minDim * 0.1)}" height="${round(minDim * 0.1)}" rx="${round(minDim * 0.025)}" transform="rotate(18 ${round(width * 0.18)} ${round(height * 0.2)})" fill="${c3}" ${stroke}/></g>`;
  }

  const wobbleAmp = style.id === "hand_drawn_outline" || style.id === "ukiyoe_woodblock" ? 2.4 : 0;
  const bodyMarkup = wobbleSvgPaths(`${midground}${hero}${foreground}`, rnd, wobbleAmp);
  const titleBanner =
    req.titleText && req.titleText.trim()
      ? `<g id="layer-typography" data-semantic-layer="typography"><text x="${round(cx)}" y="${round(height * 0.9)}" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="${round(minDim * 0.065)}" letter-spacing="2" fill="${ink}">${xmlEscape(req.titleText.trim().slice(0, 48))}</text></g>`
      : "";
  const textureLayer = overlayMarkup
    ? `<g id="layer-texture" data-semantic-layer="texture" pointer-events="none">${overlayMarkup}</g>`
    : "";

  const layers = [
    "layer-backdrop",
    "layer-atmosphere",
    "layer-midground",
    "layer-subject",
    "layer-foreground",
    ...(titleBanner ? ["layer-typography"] : []),
    ...(textureLayer ? ["layer-texture"] : []),
  ];
  const inner = sanitizeSvgFragment(`${defs}${backdropLayer}${atmosphereLayer}${bodyMarkup}${titleBanner}${textureLayer}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${extraAttr} role="img" aria-label="${xmlEscape(prompt.slice(0, 120))}">${inner}</svg>`;

  const parity = verifyVectorCraftParity(svg, { backgroundHex: bg, foregroundHex: c1, minContrast: 2.5 });

  return {
    id: uid,
    prompt,
    style,
    aspectRatio,
    dimensions: { width, height },
    palette,
    layers,
    svg,
    parity,
    recraftEquivalent: {
      style: style.recraftStyle,
      substyle: style.recraftSubstyle,
      prompt: `${prompt}, ${style.promptHints}`,
      controls: { colors: palette },
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Full Logo Architecture System (Recraft Logo Maker + Illustrator Grids)
// ---------------------------------------------------------------------------

export interface LogoSuiteRequest {
  brandName: string;
  tagline?: string;
  archetype?: LogoArchetype;
  primaryColor?: string;
  accentColor?: string;
  darkBgColor?: string;
  lightBgColor?: string;
  showGridOverlay?: boolean;
}

export interface LogoSuiteArtifact {
  brandName: string;
  archetype: LogoArchetype;
  monogramLetters: string;
  palette: { primary: string; accent: string; darkBg: string; lightBg: string };
  wcagContrastLight: number;
  wcagContrastDark: number;
  variants: {
    primaryLockupSvg: string;
    monogramMarkSvg: string;
    monochromePositiveSvg: string;
    monochromeNegativeSvg: string;
    favicon16Svg: string;
    appIconSvg: string;
  };
  productionSpecs: {
    minimumClearSpaceUnit: string;
    printBleedInches: number;
    recommendedFormats: string[];
    mockupContexts: string[];
  };
  parity: VectorCraftParityReport;
}

function deriveMonogram(brandName: string): string {
  const words = brandName.trim().split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (words.length >= 2) return `${words[0]![0]!}${words[1]![0]!}`.toUpperCase();
  if (words.length === 1 && words[0]!.length >= 2) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]?.[0] || "A").toUpperCase();
}

function safeLogoHex(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const candidate = value.trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(candidate) ? candidate : fallback;
}

export function craftLogoSuite(req: LogoSuiteRequest): LogoSuiteArtifact {
  const brandName = (req.brandName || "Atelier").trim();
  const archetype = req.archetype ?? "geometric_monogram";
  const primary = safeLogoHex(req.primaryColor, "#4f46e5");
  const accent = safeLogoHex(req.accentColor, "#06b6d4");
  const darkBg = safeLogoHex(req.darkBgColor, "#090d16");
  const lightBg = safeLogoHex(req.lightBgColor, "#ffffff");
  const mono = deriveMonogram(brandName);
  const uid = safeIdToken(`logo-${brandName}`);

  const buildSymbolInner = (fillMain: string, fillAccent: string): string => {
    switch (archetype) {
      case "emblem_badge":
        return `<path d="M50 8 L88 26 V54 C88 74 71 88 50 94 C29 88 12 74 12 54 V26 Z" fill="${fillMain}"/><path d="M50 23 L74 35 V53 C74 66 63 75 50 79 C37 75 26 66 26 53 V35 Z" fill="${fillAccent}"/><circle cx="50" cy="50" r="10" fill="${fillMain}"/>`;
      case "negative_space_symbol":
        return `<rect x="12" y="12" width="76" height="76" rx="22" fill="${fillMain}"/><path d="M32 68 L50 26 L68 68 H56 L50 52 L44 68 Z" fill="${fillAccent}"/>`;
      case "abstract_ribbon_gradient":
        return `<path d="M18 68 C18 32 44 16 68 24 C84 29 86 52 70 62 C52 74 36 52 54 38" fill="none" stroke="${fillMain}" stroke-width="14" stroke-linecap="round"/><circle cx="72" cy="70" r="10" fill="${fillAccent}"/>`;
      case "pixel_grid_app_icon":
        return `<rect x="14" y="14" width="32" height="32" rx="7" fill="${fillMain}"/><rect x="54" y="14" width="32" height="32" rx="16" fill="${fillAccent}"/><rect x="14" y="54" width="32" height="32" rx="16" fill="${fillAccent}"/><rect x="54" y="54" width="32" height="32" rx="7" fill="${fillMain}"/>`;
      case "minimal_wordmark_lockup":
        return `<circle cx="38" cy="50" r="24" fill="${fillMain}"/><circle cx="62" cy="50" r="24" fill="${fillAccent}" fill-opacity="0.82"/>`;
      case "geometric_monogram":
      default:
        return `<path d="M50 10 L86 30 V70 L50 90 L14 70 V30 Z" fill="${fillMain}"/><path d="M50 24 L74 38 V62 L50 76 L26 62 V38 Z" fill="${fillAccent}" fill-opacity="0.28"/><text x="50" y="58" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-weight="800" font-size="28" fill="#ffffff" letter-spacing="-0.04em">${xmlEscape(mono)}</text>`;
    }
  };

  const gridOverlay = req.showGridOverlay
    ? `<g id="layer-keyline-grid" opacity="0.22" stroke="#94a3b8" stroke-width="0.6" fill="none"><rect x="12" y="12" width="76" height="76"/><circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="23.5"/><line x1="0" y1="50" x2="100" y2="50"/><line x1="50" y1="0" x2="50" y2="100"/></g>`
    : "";

  const monogramMarkSvg = sanitizeSvgFragment(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="${xmlEscape(brandName)} emblem">${sanitizeSvgFragment(buildSymbolInner(primary, accent) + gridOverlay)}</svg>`);
  const monochromePositiveSvg = sanitizeSvgFragment(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="${xmlEscape(brandName)} monochrome dark mark"><rect width="100" height="100" fill="${lightBg}"/>${sanitizeSvgFragment(buildSymbolInner("#09090b", "#3f3f46"))}</svg>`);
  const monochromeNegativeSvg = sanitizeSvgFragment(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="${xmlEscape(brandName)} monochrome knockout mark"><rect width="100" height="100" fill="${darkBg}"/>${sanitizeSvgFragment(buildSymbolInner("#ffffff", "#cbd5e1"))}</svg>`);
  const favicon16Svg = sanitizeSvgFragment(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" role="img" aria-label="${xmlEscape(brandName)} 16px favicon"><rect x="1" y="1" width="14" height="14" rx="4" fill="${primary}"/><circle cx="8" cy="8" r="3.4" fill="${accent}"/></svg>`);
  const appIconSvg = sanitizeSvgFragment(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="${xmlEscape(brandName)} app icon"><defs><linearGradient id="${uid}-app" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${darkBg}"/><stop offset="100%" stop-color="${primary}"/></linearGradient></defs><rect width="100" height="100" rx="24" fill="url(#${uid}-app)"/><g transform="translate(15 15) scale(0.7)">${sanitizeSvgFragment(buildSymbolInner("#ffffff", accent))}</g></svg>`);

  const safeBrand = xmlEscape(brandName);
  const safeTag = req.tagline ? xmlEscape(req.tagline.trim().toUpperCase()) : "";
  const primaryLockupSvg = sanitizeSvgFragment([
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" width="420" height="120" role="img" aria-label="${safeBrand} brand lockup">`,
    `<g id="layer-mark" transform="translate(10 10)">${sanitizeSvgFragment(buildSymbolInner(primary, accent))}</g>`,
    `<g id="layer-wordmark">`,
    `<text x="126" y="${safeTag ? 62 : 71}" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-weight="800" font-size="36" letter-spacing="-0.03em" fill="${darkBg}">${safeBrand}</text>`,
    safeTag
      ? `<text x="128" y="88" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-weight="500" font-size="14" letter-spacing="0.06em" fill="#475569">${safeTag}</text>`
      : "",
    `</g></svg>`,
  ].join(""));

  const parity = verifyVectorCraftParity(primaryLockupSvg, { backgroundHex: lightBg, foregroundHex: primary, minContrast: 3.0 });

  return {
    brandName,
    archetype,
    monogramLetters: mono,
    palette: { primary, accent, darkBg, lightBg },
    wcagContrastLight: wcagContrastRatio(primary, lightBg),
    wcagContrastDark: wcagContrastRatio("#ffffff", darkBg),
    variants: {
      primaryLockupSvg,
      monogramMarkSvg,
      monochromePositiveSvg,
      monochromeNegativeSvg,
      favicon16Svg,
      appIconSvg,
    },
    productionSpecs: {
      minimumClearSpaceUnit: "0.5x emblem cap height around all 4 bounding edges",
      printBleedInches: 0.125,
      recommendedFormats: ["SVG (web & Figma)", "PDF/X-4 CMYK (print)", "EPS (signage)", "PNG @1x/@2x/@3x (social)"],
      mockupContexts: ["Light Header Lockup", "Dark Mode App Icon", "Business Card & Emboss", "Tote / Signage"],
    },
    parity,
  };
}

// ---------------------------------------------------------------------------
// 7. Semantic Layer Refiner (Chat2SVG Natural-Language Edit Workflow)
// ---------------------------------------------------------------------------

export type SvgRefinementOperation =
  | { kind: "recolor"; fromHex: string; toHex: string }
  | { kind: "toggle-dark-mode"; bgHex?: string; inkHex?: string }
  | { kind: "set-stroke-width"; strokeWidth: number }
  | { kind: "round-strokes" }
  | { kind: "quantize-decimals"; decimals?: number }
  | { kind: "strip-editor-metadata" };

export function refineSvgLayers(rawSvg: string, operations: SvgRefinementOperation[]): { svg: string; applied: string[] } {
  let out = sanitizeSvgFragment(rawSvg);
  const applied: string[] = [];
  const safeHex = (value: unknown): value is string =>
    typeof value === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
  const candidates: unknown[] = Array.isArray(operations) ? operations.slice(0, 64) : [];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const op = candidate as SvgRefinementOperation;
    if (op.kind === "recolor") {
      if (!safeHex(op.fromHex) || !safeHex(op.toHex)) continue;
      const fromRx = new RegExp(op.fromHex.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      out = out.replace(fromRx, op.toHex);
      applied.push(`Recolored ${op.fromHex} -> ${op.toHex}`);
    } else if (op.kind === "toggle-dark-mode") {
      const bg = safeHex(op.bgHex) ? op.bgHex : "#090d16";
      const ink = safeHex(op.inkHex) ? op.inkHex : "#f8fafc";
      out = out.replace(/fill="#ffffff"/gi, `fill="${bg}"`).replace(/fill="#0[0-9a-f]{5}"/gi, `fill="${ink}"`);
      applied.push(`Switched dark-mode polarity (${bg} / ${ink})`);
    } else if (op.kind === "set-stroke-width") {
      if (typeof op.strokeWidth !== "number" || !Number.isFinite(op.strokeWidth)) continue;
      const w = clamp(op.strokeWidth, 0.25, 24);
      out = out.replace(/stroke-width="[\d.]+"/g, `stroke-width="${w}"`);
      applied.push(`Updated stroke-width -> ${w}`);
    } else if (op.kind === "round-strokes") {
      out = out.replace(/stroke-linecap="[^"]*"/g, 'stroke-linecap="round"').replace(/stroke-linejoin="[^"]*"/g, 'stroke-linejoin="round"');
      if (!/stroke-linecap=/.test(out)) {
        out = out.replace(/<path\b/g, '<path stroke-linecap="round" stroke-linejoin="round"');
      }
      applied.push("Normalized round caps & joins");
    } else if (op.kind === "quantize-decimals") {
      if (op.decimals !== undefined && (typeof op.decimals !== "number" || !Number.isFinite(op.decimals))) continue;
      const dec = clamp(op.decimals ?? 2, 0, 4);
      out = out.replace(/\b(\d+\.\d{3,})\b/g, (m) => String(round(Number(m), dec)));
      applied.push(`Quantized SVG decimals to ${dec}dp`);
    } else if (op.kind === "strip-editor-metadata") {
      out = out
        .replace(new RegExp("<\\?xml[\\s\\S]*?\\?>", "gi"), "")
        .replace(new RegExp("<" + "!--[\\s\\S]*?--" + ">", "g"), "")
        .replace(/\s+(?:data-name|inkscape:[^=]+|sodipodi:[^=]+)="[^"]*"/gi, "");
      applied.push("Stripped editor metadata & comments (SVGO clean)");
    }
  }
  return { svg: sanitizeSvgFragment(out), applied };
}

// ---------------------------------------------------------------------------
// 8. Craft-Anything Vector & Design Parity Verifier
// ---------------------------------------------------------------------------

export interface VectorCraftParityReport {
  verdict: "PASS" | "NEEDS_FIX";
  score: number;
  checks: Array<{ name: string; ok: boolean; detail: string }>;
  issues: string[];
  fixes: string[];
  metrics: {
    byteLength: number;
    pathCount: number;
    primitiveCount: number;
    layerCount: number;
    hasViewBox: boolean;
    wcagContrast: number | null;
  };
}

export function verifyVectorCraftParity(
  svg: string,
  opts: { backgroundHex?: string; foregroundHex?: string; minContrast?: number } = {},
): VectorCraftParityReport {
  const sanitized = sanitizeSvgFragment(svg);
  const xssClean = sanitized === svg;
  const hasSvgRoot = /<svg\b[^>]*>/i.test(svg) && /<\/svg>/i.test(svg);
  const hasViewBox = /\bviewBox=["'][\d.\s-]+["']/i.test(svg);
  const pathCount = (svg.match(/<path\b/gi) ?? []).length;
  const primitiveCount = (svg.match(/<(circle|rect|ellipse|polygon|polyline|line)\b/gi) ?? []).length;
  const layerCount = (svg.match(/<g\b/gi) ?? []).length;
  const hasEditorBloat = /(?:inkscape:|sodipodi:|<metadata\b|Adobe Illustrator)/i.test(svg);
  const longFloats = (svg.match(/\d+\.\d{5,}/g) ?? []).length;

  let contrast: number | null = null;
  let contrastOk = true;
  if (opts.backgroundHex && opts.foregroundHex) {
    contrast = wcagContrastRatio(opts.foregroundHex, opts.backgroundHex);
    contrastOk = contrast >= (opts.minContrast ?? 3.0);
  }

  const checks = [
    { name: "Valid <svg> root & closing tag", ok: hasSvgRoot, detail: hasSvgRoot ? "Well-formed root" : "Missing <svg> envelope" },
    { name: "Scalable viewBox declared", ok: hasViewBox, detail: hasViewBox ? "viewBox present" : "Missing viewBox attribute" },
    { name: "Zero XSS / script tags / foreignObject", ok: xssClean, detail: xssClean ? "Sanitized clean" : "Unsafe markup detected" },
    { name: "Contains vector paths or geometric primitives", ok: pathCount + primitiveCount > 0, detail: `${pathCount} paths, ${primitiveCount} primitives` },
    { name: "Clean SVGO precision (no editor metadata / 5dp+ float bloat)", ok: !hasEditorBloat && longFloats <= 4, detail: `bloat=${hasEditorBloat}, longFloats=${longFloats}` },
    ...(contrast !== null
      ? [{ name: "WCAG contrast budget", ok: contrastOk, detail: `${contrast}:1 contrast (target >= ${opts.minContrast ?? 3.0}:1)` }]
      : []),
  ];

  const issues = checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  const fixes = checks
    .filter((c) => !c.ok)
    .map((c) => {
      if (c.name.includes("viewBox")) return "Add explicit viewBox=\"0 0 W H\" so icons & illustrations scale without clipping.";
      if (c.name.includes("XSS")) return "Run sanitizeSvgFragment() and strip inline event handlers/foreignObject.";
      if (c.name.includes("SVGO")) return "Strip Illustrator/Inkscape metadata and quantize numbers to <=2 decimal places.";
      if (c.name.includes("WCAG")) return "Darken or lighten foreground ink until contrast passes >= 3.0:1 (graphics) / 4.5:1 (text).";
      return `Fix ${c.name}`;
    });

  const passedCount = checks.filter((c) => c.ok).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return {
    verdict: issues.length === 0 ? "PASS" : "NEEDS_FIX",
    score,
    checks,
    issues,
    fixes,
    metrics: {
      byteLength: Buffer.byteLength(svg, "utf8"),
      pathCount,
      primitiveCount,
      layerCount,
      hasViewBox,
      wcagContrast: contrast,
    },
  };
}

// ---------------------------------------------------------------------------
// 9. Adobe Illustrator ExtendScript (.jsx) & Recraft/ComfyUI Workflow Emitters
// ---------------------------------------------------------------------------

export function generateIllustratorExtendScript(spec: {
  documentTitle: string;
  widthPt?: number;
  heightPt?: number;
  colorMode?: "RGB" | "CMYK";
  layers?: Array<{ name: string; fillHex?: string; rect?: [number, number, number, number] }>;
  exportSvgPath?: string;
}): string {
  const title = (spec.documentTitle || "OpenCrew_Vector_Art").replace(/[^a-zA-Z0-9 _.-]/g, "").slice(0, 64);
  const w = clamp(spec.widthPt ?? 800, 16, 14400);
  const h = clamp(spec.heightPt ?? 800, 16, 14400);
  const space = spec.colorMode === "CMYK" ? "DocumentColorSpace.CMYK" : "DocumentColorSpace.RGB";
  const layers = spec.layers?.length
    ? spec.layers
    : [
        { name: "Backdrop", fillHex: "#0f172a", rect: [0, h, w, h] as [number, number, number, number] },
        { name: "Primary_Vector", fillHex: "#38bdf8", rect: [w * 0.25, h * 0.75, w * 0.5, h * 0.5] as [number, number, number, number] },
      ];

  const layerBlocks = layers
    .map((layer, idx) => {
      const safeName = layer.name.replace(/[^a-zA-Z0-9_-]/g, "_") || `Layer_${idx}`;
      const [r, g, b] = parseHexRgb(layer.fillHex ?? "#4f46e5");
      const [lx, ty, lw, lh] = layer.rect ?? [100, h - 100, 200, 200];
      return [
        `  var lyr${idx} = doc.layers.add();`,
        `  lyr${idx}.name = "${safeName}";`,
        `  var rect${idx} = lyr${idx}.pathItems.rectangle(${round(ty)}, ${round(lx)}, ${round(lw)}, ${round(lh)});`,
        `  var col${idx} = new RGBColor(); col${idx}.red = ${r}; col${idx}.green = ${g}; col${idx}.blue = ${b};`,
        `  rect${idx}.filled = true; rect${idx}.fillColor = col${idx}; rect${idx}.stroked = false;`,
      ].join("\n");
    })
    .join("\n");

  const exportPath = (spec.exportSvgPath || "~/Desktop/opencrew-vector-export.svg")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 4096) || "~/Desktop/opencrew-vector-export.svg";
  const safeExportPath = JSON.stringify(exportPath).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  return [
    `// OpenCrew Vector Studio — Safe Parameterized Adobe Illustrator ExtendScript (.jsx)`,
    `// Compatible with krVatsal/illustrator-mcp & Adobe Illustrator CC`,
    `(function () {`,
    `  var preset = new DocumentPreset();`,
    `  preset.title = "${title}";`,
    `  preset.width = ${w};`,
    `  preset.height = ${h};`,
    `  preset.colorMode = ${space};`,
    `  var doc = app.documents.addDocument(DocumentColorSpace.${spec.colorMode === "CMYK" ? "CMYK" : "RGB"}, preset);`,
    layerBlocks,
    `  var svgOpts = new ExportOptionsSVG();`,
    `  svgOpts.embedRasterImages = false;`,
    `  svgOpts.fontSubsetting = SVGFontSubsetting.None;`,
    `  svgOpts.coordinatePrecision = 2;`,
    `  doc.exportFile(new File(${safeExportPath}), ExportType.SVG, svgOpts);`,
    `})();`,
  ].join("\n");
}

export function buildRecraftAndComfyWorkflow(spec: {
  prompt: string;
  styleId?: string;
  mode?: "vector_illustration" | "digital_illustration" | "logo_and_vectorize";
  size?: string;
}): {
  recraftRemoteMcpUrl: string;
  ideogramVectorizerUrl: string;
  mcpCallPlan: Array<{ tool: string; arguments: Record<string, unknown> }>;
  comfyUiRecraftWorkflow: Record<string, unknown>;
} {
  const style = findVectorArtStyle(spec.styleId || "editorial_bold_blocking");
  const mode = spec.mode ?? "vector_illustration";
  const model = mode === "vector_illustration" ? "recraftv3_vector" : "recraftv3";

  return {
    recraftRemoteMcpUrl: "https://mcp.recraft.ai/mcp",
    ideogramVectorizerUrl: "https://ideogram.ai/tools/vectorizer/",
    mcpCallPlan:
      mode === "logo_and_vectorize"
        ? [
            {
              tool: "generate_image",
              arguments: {
                prompt: `${spec.prompt}, clean scalable brand mark, ${style.promptHints}`,
                model: "recraftv3_vector",
                style: "vector_illustration",
                size: spec.size ?? "1024x1024",
              },
            },
            { tool: "vectorize_image", arguments: { image: "<generated_or_raster_url>" } },
          ]
        : [
            {
              tool: "generate_image",
              arguments: {
                prompt: `${spec.prompt}, ${style.promptHints}`,
                model,
                style: style.recraftStyle,
                substyle: style.recraftSubstyle,
                size: spec.size ?? "1024x1024",
              },
            },
          ],
    comfyUiRecraftWorkflow: {
      "1": {
        class_type: "RecraftClient",
        inputs: { api_token: "" },
      },
      "2": {
        class_type: "RecraftImageGenerator",
        inputs: {
          client: ["1", 0],
          prompt: `${spec.prompt}, ${style.promptHints}`,
          style: style.recraftStyle,
          substyle: style.recraftSubstyle,
          image_size: spec.size ?? "1024x1024",
          model: "recraftv3",
          seed: 42,
        },
      },
      "3": {
        class_type: "RecraftBackgroundRemover",
        inputs: { client: ["1", 0], image: ["2", 0], seed: 42 },
      },
      "4": {
        class_type: "RecraftClarityUpscaler",
        inputs: { client: ["1", 0], image: ["3", 0], seed: 42 },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 10. Free/OSS Freeform Complex Vector Scene Composer & Local Neural Pipelines
//     (Chat2SVG + Unlimited-SVG + StarVector + Recraft-Style Discipline — $0)
// ---------------------------------------------------------------------------

export interface FreeformVectorLayerInput {
  id: string;
  semanticRole?: string;
  svgMarkup: string;
  opacity?: number;
}

export interface FreeformVectorRequest {
  title: string;
  styleId?: VectorArtStyleId | string;
  width?: number;
  height?: number;
  palette?: string[];
  strictFlat?: boolean;
  handDrawnWobble?: number;
  customDefs?: string;
  layers?: FreeformVectorLayerInput[];
  rawSvg?: string;
  uid?: string;
}

export interface FreeformVectorArtifact {
  id: string;
  title: string;
  style: VectorArtStyleSpec;
  dimensions: { width: number; height: number };
  palette: [string, string, string, string, string];
  layers: string[];
  svg: string;
  parity: VectorCraftParityReport;
  strictFlatApplied: boolean;
  wobbleApplied: number;
}

export function composeFreeformVectorSvg(req: FreeformVectorRequest): FreeformVectorArtifact {
  const title = (req.title || "Custom Vector Scene").trim();
  const style = findVectorArtStyle(req.styleId || "editorial_bold_blocking");
  const width = clamp(Math.round(req.width ?? 800), 64, 4096);
  const height = clamp(Math.round(req.height ?? 800), 64, 4096);
  const palette: [string, string, string, string, string] = [
    req.palette?.[0] ?? style.palette[0],
    req.palette?.[1] ?? style.palette[1],
    req.palette?.[2] ?? style.palette[2],
    req.palette?.[3] ?? style.palette[3],
    req.palette?.[4] ?? style.palette[4],
  ];
  const [bg, c1] = palette;
  const rnd = seededRand(`${title}|${style.id}|${width}x${height}`);
  const uid = safeIdToken(req.uid ?? `free-${Math.round(rnd() * 99999)}`);
  const strictFlat = Boolean(req.strictFlat);
  const defaultWobble = style.id === "hand_drawn_outline" || style.id === "ukiyoe_woodblock" ? 2.2 : 0;
  const wobbleAmp = clamp(req.handDrawnWobble ?? defaultWobble, 0, 8);

  const { defs, overlayMarkup, extraAttr } = buildArtisticDefs(
    uid,
    strictFlat ? { ...style, textureGrain: 0 } : style,
    palette,
  );
  const safeCustomDefs = req.customDefs ? sanitizeSvgFragment(req.customDefs) : "";
  const mergedDefs = safeCustomDefs
    ? defs.replace("</defs>", `${safeCustomDefs}</defs>`)
    : defs;

  let layerNames: string[] = [];
  let assembledLayers = "";

  if (req.layers && req.layers.length > 0) {
    layerNames = req.layers.map((l, idx) => safeIdToken(l.id || `layer-${idx + 1}`));
    assembledLayers = req.layers
      .map((l, idx) => {
        const gid = safeIdToken(l.id || `layer-${idx + 1}`);
        const role = xmlEscape(l.semanticRole || gid);
        const opAttr =
          typeof l.opacity === "number" && l.opacity < 1 ? ` opacity="${round(clamp(l.opacity, 0.05, 1), 2)}"` : "";
        const safeContent = sanitizeSvgFragment(l.svgMarkup || "");
        const styledContent =
          gid === "layer-backdrop" || gid === "backdrop"
            ? safeContent
            : wobbleSvgPaths(safeContent, rnd, wobbleAmp);
        return `<g id="${gid}" data-semantic-layer="${role}"${opAttr}>${styledContent}</g>`;
      })
      .join("");
  } else if (req.rawSvg && req.rawSvg.trim()) {
    const innerOnly = req.rawSvg
      .replace(/^[\s\S]*?<svg\b[^>]*>/i, "")
      .replace(/<\/svg>[\s\S]*$/i, "");
    const safeInner = wobbleSvgPaths(sanitizeSvgFragment(innerOnly), rnd, wobbleAmp);
    layerNames = ["layer-backdrop", "layer-freeform-scene"];
    assembledLayers = `<g id="layer-backdrop" data-semantic-layer="backdrop"><rect width="${width}" height="${height}" fill="${bg}"/></g><g id="layer-freeform-scene" data-semantic-layer="freeform">${safeInner}</g>`;
  } else {
    const fallback = craftVectorIllustration({
      prompt: title,
      styleId: style.id,
      palette,
      uid,
    });
    return {
      id: fallback.id,
      title,
      style,
      dimensions: fallback.dimensions,
      palette,
      layers: fallback.layers,
      svg: fallback.svg,
      parity: fallback.parity,
      strictFlatApplied: strictFlat,
      wobbleApplied: wobbleAmp,
    };
  }

  let body = `${mergedDefs}${assembledLayers}`;
  if (!strictFlat && overlayMarkup) {
    body += `<g id="layer-texture" data-semantic-layer="texture" pointer-events="none">${overlayMarkup}</g>`;
    layerNames.push("layer-texture");
  }
  if (strictFlat) {
    // Recraft vector_illustration discipline: enforce solid flat fills without gradient blur
    body = body.replace(/fill="url\(#[^)]+\)"/gi, `fill="${c1}"`);
  }

  const refined = refineSvgLayers(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"${extraAttr} role="img" aria-label="${xmlEscape(title.slice(0, 120))}">${sanitizeSvgFragment(body)}</svg>`,
    [{ kind: "quantize-decimals", decimals: 2 }, { kind: "strip-editor-metadata" }],
  );

  const parity = verifyVectorCraftParity(refined.svg, {
    backgroundHex: bg,
    foregroundHex: c1,
    minContrast: 2.5,
  });

  return {
    id: uid,
    title,
    style,
    dimensions: { width, height },
    palette,
    layers: layerNames,
    svg: refined.svg,
    parity,
    strictFlatApplied: strictFlat,
    wobbleApplied: wobbleAmp,
  };
}

export type OssNeuralPipelineEngine =
  | "free_llm_chat2svg_chromium"
  | "local_comfy_flux_vtracer"
  | "local_starvector_omnisvg";

export function buildLocalOssNeuralVectorPipeline(spec: {
  prompt: string;
  styleId?: string;
  engine?: OssNeuralPipelineEngine;
  palette?: string[];
}): {
  engine: OssNeuralPipelineEngine;
  requiresPaidApi: false;
  requiresOAuth: false;
  license: string;
  steps: string[];
  promptBlueprint: {
    architecturalPrompt: string;
    palette: string[];
    style: VectorArtStyleSpec;
  };
  comfyUiOpenSourceGraph?: Record<string, unknown>;
  cliCommands: string[];
} {
  const style = findVectorArtStyle(spec.styleId || "editorial_bold_blocking");
  const engine = spec.engine ?? "free_llm_chat2svg_chromium";
  const palette = spec.palette?.length ? spec.palette : [...style.palette];
  const architecturalPrompt = [
    `1. Style: ${style.name} (${style.family}) — ${style.promptHints}.`,
    `2. Core Subject & Scene: ${spec.prompt}.`,
    `3. Palette Lock: strictly restrict fills & strokes to [${palette.join(", ")}].`,
    `4. Discipline: ${style.family === "vector_illustration" ? "solid flat fills, clean closed cubic Bezier paths, zero gradients/bokeh" : "layered semantic vector fills + crisp accent strokes + subtle print texture"}.`,
  ].join(" ");

  if (engine === "local_comfy_flux_vtracer") {
    return {
      engine,
      requiresPaidApi: false,
      requiresOAuth: false,
      license: "Apache-2.0 (FLUX.1-schnell) + MIT/Apache-2.0 (VTracer)",
      steps: [
        "1. Generate clean flat-edge concept artwork locally via open-weight FLUX.1-schnell or SDXL in local ComfyUI (zero Recraft cloud API).",
        "2. Export PNG buffer and trace to multi-layer stacked Bezier SVG via mcp_vector_studio tool vector_trace_raster_to_svg (preset: 'illustration' or 'logo').",
        "3. Quantize decimals, lock brand hex colors via vector_refine_svg_layer, and verify 100/100 via vector_verify_craft_parity.",
      ],
      promptBlueprint: { architecturalPrompt, palette, style },
      comfyUiOpenSourceGraph: {
        "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: "flux1-schnell-fp8.safetensors" } },
        "2": { class_type: "CLIPTextEncode", inputs: { text: architecturalPrompt, clip: ["1", 1] } },
        "3": { class_type: "EmptyLatentImage", inputs: { width: 1024, height: 1024, batch_size: 1 } },
        "4": {
          class_type: "KSampler",
          inputs: { model: ["1", 0], positive: ["2", 0], latent_image: ["3", 0], steps: 4, cfg: 1.0, sampler_name: "euler", seed: 42 },
        },
        "5": { class_type: "VAEDecode", inputs: { samples: ["4", 0], vae: ["1", 2] } },
        "6": { class_type: "SaveImage", inputs: { images: ["5", 0], filename_prefix: "opencrew_oss_vector_concept" } },
      },
      cliCommands: [
        "# Trace saved ComfyUI PNG locally into smooth stacked Bezier SVG (0 cloud cost):",
        "vtracer --input output/opencrew_oss_vector_concept_00001_.png --output output/vector_final.svg --colormode color --hierarchical stacked --mode spline",
      ],
    };
  }

  if (engine === "local_starvector_omnisvg") {
    return {
      engine,
      requiresPaidApi: false,
      requiresOAuth: false,
      license: "Apache-2.0 (StarVector / OmniSVG) + MIT (SVGDreamer)",
      steps: [
        "1. Run open-weight StarVector (joanrod/star-vector) or OmniSVG locally to emit primitive-first or decoupled multi-layer SVG code.",
        "2. Pass raw SVG output into vector_compose_freeform_svg (rawSvg) to enforce XSS sanitization, apply style treatments, and quantize floats.",
        "3. Verify viewBox, layer cleanliness, and WCAG contrast with vector_verify_craft_parity.",
      ],
      promptBlueprint: { architecturalPrompt, palette, style },
      cliCommands: [
        "python3 -m pip install starvector svgpathtools",
        "# Or clone Apache-2.0 OmniSVG / MIT PyTorch-SVGRender for local GPU inference without Recraft OAuth",
      ],
    };
  }

  return {
    engine: "free_llm_chat2svg_chromium",
    requiresPaidApi: false,
    requiresOAuth: false,
    license: "MIT (OpenCrew Built-In + Chat2SVG Architecture)",
    steps: [
      "1. Decompose the brief with the 8-part Recraft architectural graph (style, background, primary character/subject pose, attributes, secondary objects, directional cel-shadows, Style Palette hex lock, SVG hygiene).",
      "2. Author multi-layer <path>/<circle>/<polygon> SVG markup directly with your selected OpenCrew model (hosted API, local open-weight model, CLI, or ACP) and assemble via vector_compose_freeform_svg.",
      "3. Render the generated .svg in OpenCrew's built-in Playwright Chromium (mcp_browser + craft_inspect_target) to visually inspect silhouettes, proportions, and negative space.",
      "4. Iterate via vector_refine_svg_layer until vector_verify_craft_parity scores 100/100 PASS, then optionally emit .jsx via vector_export_illustrator_jsx.",
    ],
    promptBlueprint: { architecturalPrompt, palette, style },
    cliCommands: [
      "# Zero external binaries or keys required: execute directly inside Graphic Design agent chat via mcp_vector_studio",
    ],
  };
}
