/**
 * Clean-room Kinetic SVG Icon & Spatial Foley Craft Engine (MIT).
 *
 * Implements the full 24x24 5-style optical iconography architecture (`outline`,
 * `solid`, `duotone`, `glass`, `tonal`), hierarchical `data-rig-layer` `<g>` rigging,
 * 120 Hz 4x-substepped damped spring physics (`push`, `hold`, `turn`, `follow`),
 * spring residue diagnostics, all 21 physically modeled resonant foley materials
 * with travel-lead 3D stereo panning, and multi-target emitters (inline SVG,
 * React forwardRef, Light-DOM Web Component, static `<symbol>` sprites, and
 * single-swatch Figma component specs).
 */

import { SaxesParser } from "saxes";

export const SVG_ICON_VARIANTS = ["outline", "solid", "duotone", "glass", "tonal"] as const;
export type SvgIconVariant = (typeof SVG_ICON_VARIANTS)[number];

export const FOLEY_MATERIALS = [
  "brass",
  "wood",
  "glass",
  "metal",
  "plastic",
  "paper",
  "cardboard",
  "cloth",
  "bubble",
  "water",
  "air",
  "heartbeat",
  "rubber",
  "tick",
  "coin",
  "shutter",
  "spring",
  "blip",
  "stone",
  "leaf",
  "felt",
] as const;
export type FoleyMaterial = (typeof FOLEY_MATERIALS)[number];

export const FOLEY_STEREO_WIDTHS: Record<FoleyMaterial, number> = {
  brass: 0.55,
  glass: 0.5,
  coin: 0.45,
  water: 0.4,
  spring: 0.35,
  bubble: 0.35,
  air: 0.3,
  metal: 0.3,
  leaf: 0.25,
  blip: 0.25,
  paper: 0.2,
  shutter: 0.2,
  plastic: 0.2,
  cardboard: 0.2,
  cloth: 0.15,
  wood: 0.15,
  rubber: 0.15,
  stone: 0.1,
  tick: 0.1,
  felt: 0.1,
  heartbeat: 0,
};

export const RIG_RATE_HZ = 120;
export const FOLEY_SAMPLE_RATE = 44100;
export const RIG_CHANNELS = ["x", "y", "r", "sq", "s", "o"] as const;
export type RigChannelName = (typeof RIG_CHANNELS)[number];

export type ImpulseTuple = [amount: number, startSec: number, endSec: number];
export type HoldTuple = [amount: number, startSec: number, endSec: number, rampSec: number];

export interface SvgCraftMotionChannel {
  /** Smooth sin^2 bumps that rise and settle back to 0: [amount, startSec, endSec]. */
  push?: ImpulseTuple[];
  /** Eased plateau holds: [amount, startSec, endSec, rampSec]. */
  hold?: HoldTuple[];
  /** Cumulative rotation transitions (r channel only; total must satisfy n-fold symmetry 360/n). */
  turn?: ImpulseTuple[];
  /** Continuous-time damped spring parameters [frequencyHz, dampingRatio]. */
  spring?: [freqHz: number, dampingRatio: number];
  /** Follow another layer (or earlier channel on same layer): [layerIndex, channelName]. */
  follow?: [layerIndex: number, channel: RigChannelName];
  /** Optional scalar gain applied to followed leader signal. */
  gain?: number;
  /** Subtract leader displacement so nested child layers transform cleanly inside parent rig. */
  relative?: boolean;
}

export interface SvgCraftLayerRig {
  /** Parent layer index (-1 for root/artboard). */
  parent: number;
  /** Transform origin X in the 24x24 grid. */
  ox: number;
  /** Transform origin Y in the 24x24 grid. */
  oy: number;
  /** Per-channel choreography. */
  channels: Partial<Record<RigChannelName, SvgCraftMotionChannel>>;
  /** Optional visual center of mass and ink area [cx, cy, area] for spatial panning. */
  mass?: [cx: number, cy: number, area: number];
}

export interface SvgCraftSoundStrike {
  /** Acoustic material family. */
  m: FoleyMaterial;
  /** Strike onset in seconds. */
  t: number;
  /** Velocity scalar (0.05..1.5). */
  v: number;
  /** Optional pitch multiplier (0.5..2.0). */
  p?: number;
}

export interface SvgCraftMotionSpec {
  /** Total gesture duration in milliseconds (100..5000). */
  ms: number;
  /** Primary gesture vector hint [dx, dy] on unit scale. */
  dir?: [number, number];
  /** Material foley strike list for Web Audio spatial synthesis. */
  sound?: SvgCraftSoundStrike[];
  /** Default layer choreography used by `outline` / `duotone`. */
  outline: SvgCraftLayerRig[];
  /** Optional variant override used by `solid` / `glass` / `tonal`. */
  solid?: SvgCraftLayerRig[];
}

export interface SvgCraftLayerFragment {
  /** 0-based rig layer index matching SvgCraftMotionSpec layer order. */
  layer: number;
  /** Parent rig layer index (-1 when root). */
  parent: number;
  /** Origin [ox, oy] in the 24x24 coordinate system. */
  origin: [number, number];
  /** Inner SVG geometric primitives (sanitized `<path>`, `<circle>`, `<rect>`, etc.). */
  inner: string;
}

export interface SvgCraftVariantArt {
  /** Layer fragments for hierarchical `<g data-rig-layer="...">` assembly. */
  layers?: SvgCraftLayerFragment[];
  /** Optional raw markup template (supports `__ID_PREFIX__` token for unique gradient/mask IDs). */
  rawMarkup?: string;
  /** Optional per-layer visual mass [cx, cy, area]. */
  mass?: Array<[number, number, number]>;
}

export interface SvgCraftIconSpec {
  id: string;
  name: string;
  category: string;
  description?: string;
  svg: Partial<Record<SvgIconVariant, SvgCraftVariantArt>>;
  motion: SvgCraftMotionSpec;
}

export interface SvgCraftKeyframe {
  offset: number;
  transform: string;
  opacity: number;
}

export interface SvgCraftSpatialPoint {
  t: number;
  x: number;
  y: number;
  z: number;
  azimuthDeg: number;
  elevationDeg: number;
  distance: number;
}

export interface SvgCraftStereoBuffer {
  sampleRate: number;
  durationMs: number;
  frameCount: number;
  stereoWidth: number;
  peakPan: number;
  left: Float32Array;
  right: Float32Array;
}

export interface SvgCraftBuildResult {
  id: string;
  name: string;
  category: string;
  variant: SvgIconVariant;
  derivedVariant: boolean;
  uid: string;
  size: number;
  durationMs: number;
  springResidue: number;
  markup: string;
  svg: string;
  keyframesByLayer: Record<number, SvgCraftKeyframe[]>;
  spatialTrajectory: SvgCraftSpatialPoint[];
  soundCues: Array<SvgCraftSoundStrike & { stereoWidth: number }>;
  audioSynthesis: {
    sampleRate: number;
    durationMs: number;
    frameCount: number;
    stereoWidth: number;
    peakPan: number;
  };
  validation: { valid: boolean; errors: string[] };
  previewHtml: string;
}

const CHANNEL_LIMITS: Record<RigChannelName, number> = {
  x: 26,
  y: 26,
  r: 720,
  sq: 0.6,
  s: 1.5,
  o: 1,
};

const TAU = Math.PI * 2;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeAttr(value: string): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function sanitizeUidToken(value: string): string {
  return String(value ?? "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 48);
}

function safeComponentIdentifier(value: string): string {
  const parts = (typeof value === "string" ? value : "").match(/[A-Za-z0-9]+/g) ?? [];
  const identifier = parts.map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`).join("");
  return /^[A-Za-z]/.test(identifier) ? identifier : `Icon${identifier}`;
}

function safeMotionDurationMs(motion: SvgCraftMotionSpec): number {
  const duration = motion && typeof motion === "object" ? motion.ms : undefined;
  return typeof duration === "number" && Number.isFinite(duration) ? clamp(duration, 100, 5000) : 1000;
}

const MAX_SVG_FRAGMENT_LENGTH = 512 * 1024;
const MAX_SVG_FRAGMENT_ELEMENTS = 8192;
const MAX_SVG_NESTING = 128;
const MAX_ICON_RIG_LAYERS = 128;
const MAX_MOTION_EVENTS = 256;
const MAX_FOLEY_STRIKES = 64;
const MAX_FOLEY_ONSET_SEC = 5;

const SAFE_SVG_ELEMENTS = new Set([
  "svg", "g", "defs", "path", "circle", "ellipse", "rect", "line", "polygon", "polyline",
  "linearGradient", "radialGradient", "stop", "mask", "clipPath", "pattern", "symbol",
  "filter", "feGaussianBlur", "feColorMatrix", "feComponentTransfer", "feFuncA", "feFuncR", "feFuncG", "feFuncB",
  "feDropShadow", "feTurbulence", "feMorphology", "feComposite", "feBlend", "feOffset", "feFlood", "feMerge", "feMergeNode",
  "title", "desc", "text", "tspan",
]);

const SAFE_SVG_ATTRIBUTES = new Set([
  "aria-hidden", "aria-label", "role", "id", "class", "title", "xmlns",
  "data-craft-icon", "data-variant", "data-rig-layer", "data-semantic-layer", "data-color-layer", "data-color", "data-grid-item",
  "viewBox", "preserveAspectRatio", "width", "height", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "d", "points",
  "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity", "stroke-dasharray", "stroke-dashoffset",
  "opacity", "transform", "style", "pointer-events", "shape-rendering", "color", "filter", "mask", "clip-path",
  "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "fr", "offset", "stop-color", "stop-opacity",
  "patternUnits", "patternContentUnits", "patternTransform", "maskUnits", "maskContentUnits", "mask-type", "filterUnits", "primitiveUnits",
  "stdDeviation", "dx", "dy", "flood-color", "flood-opacity", "baseFrequency", "numOctaves", "seed", "stitchTiles",
  "type", "values", "slope", "intercept", "amplitude", "exponent", "operator", "in", "in2", "result", "color-interpolation-filters",
  "font-family", "font-weight", "font-size", "font-style", "letter-spacing", "text-anchor", "dominant-baseline", "textLength", "lengthAdjust",
]);

const SVG_REFERENCE_ATTRIBUTES = new Set(["fill", "stroke", "filter", "mask", "clip-path"]);
const SVG_PAINT_ATTRIBUTES = new Set(["fill", "stroke", "stop-color", "flood-color", "color"]);
const SVG_INTERNAL_URL = /^url\(\s*(?:#[-A-Za-z_0-9.]{1,128}|"#[-A-Za-z_0-9.]{1,128}"|'#[-A-Za-z_0-9.]{1,128}')\s*\)$/i;
const SVG_SAFE_COLOR = /^(?:none|currentcolor|transparent|[a-z]{1,32}|#[0-9a-f]{3,8}|rgba?\(\s*[-+\d.% ,/]+\s*\)|hsla?\(\s*[-+\d.% ,/]+\s*\))$/i;

function isSafeSvgAttribute(name: string, value: string): boolean {
  if (!SAFE_SVG_ATTRIBUTES.has(name) || value.length > 64 * 1024) return false;
  if (name === "xmlns") return value === "http://www.w3.org/2000/svg";
  if (name === "id") return /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(value);
  if (name === "style") {
    const match = /^transform-box\s*:\s*view-box\s*;\s*transform-origin\s*:\s*(-?(?:\d+(?:\.\d*)?|\.\d+))%\s+(-?(?:\d+(?:\.\d*)?|\.\d+))%$/i.exec(value.trim());
    return Boolean(match && Math.abs(Number(match[1])) <= 1000 && Math.abs(Number(match[2])) <= 1000);
  }
  if (/\burl\s*\(/i.test(value)) return SVG_REFERENCE_ATTRIBUTES.has(name) && SVG_INTERNAL_URL.test(value.trim());
  if (SVG_PAINT_ATTRIBUTES.has(name)) return SVG_SAFE_COLOR.test(value.trim());
  return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

function escapeXmlText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * Parses and serializes an SVG fragment using an allowlist. This deliberately excludes
 * links, images, CSS stylesheets, event attributes, foreignObject, and animation elements;
 * entity references are decoded before attributes are checked.
 */
export function sanitizeSvgFragment(raw: string): string {
  const source = String(raw ?? "");
  if (!source || source.length > MAX_SVG_FRAGMENT_LENGTH) return "";

  const stack: Array<{ name: string; keep: boolean }> = [];
  let cleaned = "";
  let changed = false;
  let invalid = false;
  let elementCount = 0;
  const parser = new SaxesParser({ fragment: true, position: false, xmlns: false });

  parser.on("error", () => { invalid = true; });
  parser.on("doctype", () => { invalid = true; });
  parser.on("xmldecl", () => { changed = true; });
  parser.on("processinginstruction", () => { changed = true; });
  parser.on("comment", () => { /* Well-formed XML comments are inert and remain in the untouched source. */ });
  parser.on("text", (text) => {
    if (stack.length === 0 || stack[stack.length - 1]!.keep) cleaned += escapeXmlText(text);
  });
  parser.on("cdata", (text) => {
    changed = true;
    if (stack.length === 0 || stack[stack.length - 1]!.keep) cleaned += escapeXmlText(text);
  });
  parser.on("opentag", (tag) => {
    elementCount += 1;
    if (elementCount > MAX_SVG_FRAGMENT_ELEMENTS || stack.length >= MAX_SVG_NESTING) {
      invalid = true;
      throw new Error("SVG fragment exceeds structural limits");
    }
    const parentKept = stack.length === 0 || stack[stack.length - 1]!.keep;
    const keep = parentKept && SAFE_SVG_ELEMENTS.has(tag.name) && !tag.name.includes(":");
    if (!keep) changed = true;
    stack.push({ name: tag.name, keep });
    if (!keep) return;

    const attrs: string[] = [];
    for (const [name, value] of Object.entries(tag.attributes)) {
      if (!isSafeSvgAttribute(name, value)) {
        changed = true;
        continue;
      }
      attrs.push(`${name}="${escapeAttr(value)}"`);
    }
    cleaned += `<${tag.name}${attrs.length ? ` ${attrs.join(" ")}` : ""}>`;
  });
  parser.on("closetag", () => {
    const frame = stack.pop();
    if (frame?.keep) cleaned += `</${frame.name}>`;
  });

  try {
    parser.write(source).close();
  } catch {
    invalid = true;
  }
  if (invalid || stack.length > 0) return "";
  return changed ? cleaned.trim() : source.trim();
}

export function variantMotionFamily(variant: SvgIconVariant): "outline" | "solid" {
  return variant === "solid" || variant === "glass" || variant === "tonal" ? "solid" : "outline";
}

function smoothBump(t: number, start: number, end: number): number {
  if (t <= start || t >= end || end <= start) return 0;
  const s = Math.sin((Math.PI * (t - start)) / (end - start));
  return s * s;
}

function smoothStep(t: number, start: number, end: number): number {
  if (t <= start) return 0;
  if (t >= end || end <= start) return 1;
  const u = (t - start) / (end - start);
  const s = Math.sin((Math.PI * u) / 2);
  return s * s;
}

function smoothPlateau(t: number, start: number, end: number, ramp: number): number {
  if (t <= start || t >= end || ramp <= 0) return 0;
  if (t < start + ramp) return smoothStep(t, start, start + ramp);
  if (t > end - ramp) return 1 - smoothStep(t, end - ramp, end);
  return 1;
}

function solveDampedSpring(target: Float64Array, freqHz: number, dampingRatio: number): Float64Array {
  const result = new Float64Array(target.length);
  const omega = 2 * Math.PI * clamp(freqHz, 0.25, 25);
  const damping = clamp(dampingRatio, 0.05, 4);
  const substeps = 4;
  const dt = 1 / (RIG_RATE_HZ * substeps);
  let position = 0;
  let velocity = 0;
  for (let i = 0; i < target.length; i++) {
    for (let k = 0; k < substeps; k++) {
      const accel = omega * omega * ((target[i] ?? 0) - position) - 2 * damping * omega * velocity;
      velocity += accel * dt;
      position += velocity * dt;
    }
    result[i] = position;
  }
  return result;
}

/**
 * Validates choreography bounds, rotational symmetry on `turn`, and follow order.
 * All nested arrays are capped and shape-checked because specs also arrive from HTTP/agent input.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteTuple(value: unknown, size: number): number[] | undefined {
  if (!Array.isArray(value) || value.length !== size || !value.every((part) => typeof part === "number" && Number.isFinite(part))) return undefined;
  return value as number[];
}

function safeMotionTuples(value: unknown, size: number): number[][] {
  if (!Array.isArray(value)) return [];
  const tuples: number[][] = [];
  for (const entry of value.slice(0, MAX_MOTION_EVENTS)) {
    const tuple = finiteTuple(entry, size);
    if (tuple) tuples.push(tuple);
  }
  return tuples;
}

function safeFollowReference(value: unknown): [number, RigChannelName] | undefined {
  if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "number" || !Number.isInteger(value[0]) ||
      value[0] < 0 || value[0] >= MAX_ICON_RIG_LAYERS || typeof value[1] !== "string" ||
      !RIG_CHANNELS.includes(value[1] as RigChannelName)) return undefined;
  return [value[0], value[1] as RigChannelName];
}

function safeSpringParameters(value: unknown): [number, number] | undefined {
  const tuple = finiteTuple(value, 2);
  return tuple && tuple[0]! > 0 && tuple[1]! > 0 ? [tuple[0]!, tuple[1]!] : undefined;
}

export function validateMotionSpec(motion: SvgCraftMotionSpec): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(motion)) return { valid: false, errors: ["motion spec must be an object"] };

  const ms = motion.ms;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 100 || ms > 5000) {
    errors.push("motion.ms must be between 100 and 5000 ms");
  }
  const seconds = typeof ms === "number" && Number.isFinite(ms) ? clamp(ms, 100, 5000) / 1000 : 1;

  const validateTrackList = (tracks: unknown, label: string) => {
    if (!Array.isArray(tracks) || tracks.length === 0) {
      errors.push(`${label} must have at least 1 rigged layer`);
      return;
    }
    if (tracks.length > MAX_ICON_RIG_LAYERS) {
      errors.push(`${label} exceeds the ${MAX_ICON_RIG_LAYERS}-layer limit`);
      return;
    }
    tracks.forEach((candidate, idx) => {
      if (!isRecord(candidate)) {
        errors.push(`${label}[${idx}] must be an object`);
        return;
      }
      const ox = candidate.ox;
      const oy = candidate.oy;
      const parent = candidate.parent;
      if (typeof ox !== "number" || !Number.isFinite(ox) || ox < -12 || ox > 36) {
        errors.push(`${label}[${idx}].ox outside artboard margin [-12, 36]`);
      }
      if (typeof oy !== "number" || !Number.isFinite(oy) || oy < -12 || oy > 36) {
        errors.push(`${label}[${idx}].oy outside artboard margin [-12, 36]`);
      }
      if (typeof parent !== "number" || !Number.isInteger(parent) || parent < -1 || parent >= idx) {
        errors.push(`${label}[${idx}].parent must reference an earlier layer (< ${idx}) or -1`);
      }
      if (!isRecord(candidate.channels)) {
        errors.push(`${label}[${idx}].channels must be an object`);
        return;
      }
      for (const channelName of Object.keys(candidate.channels)) {
        if (!RIG_CHANNELS.includes(channelName as RigChannelName)) errors.push(`${label}[${idx}] has an unknown motion channel`);
      }

      for (const chName of RIG_CHANNELS) {
        const rawChannel = candidate.channels[chName];
        if (rawChannel === undefined) continue;
        if (!isRecord(rawChannel)) {
          errors.push(`${label}[${idx}].${chName} must be an object`);
          continue;
        }
        const ch = rawChannel;
        const limit = CHANNEL_LIMITS[chName];
        const validateEvents = (key: "push" | "hold" | "turn", size: number): number[][] => {
          const value = ch[key];
          if (value === undefined) return [];
          if (!Array.isArray(value)) {
            errors.push(`${label}[${idx}].${chName}.${key} must be an array`);
            return [];
          }
          if (value.length > MAX_MOTION_EVENTS) {
            errors.push(`${label}[${idx}].${chName}.${key} exceeds the ${MAX_MOTION_EVENTS}-event limit`);
            return [];
          }
          const tuples: number[][] = [];
          for (const item of value) {
            const tuple = finiteTuple(item, size);
            if (!tuple) {
              errors.push(`${label}[${idx}].${chName}.${key} contains an invalid tuple`);
              continue;
            }
            tuples.push(tuple);
          }
          return tuples;
        };
        const pushes = validateEvents("push", 3);
        for (const [amount, start, end] of pushes) {
          if (Math.abs(amount!) > limit * 1.5) errors.push(`${label}[${idx}].${chName}.push amount out of bounds`);
          if (start! < -0.5 || end! <= start! || end! > seconds + 0.001) {
            errors.push(`${label}[${idx}].${chName}.push window invalid for ${seconds}s`);
          }
        }
        const holds = validateEvents("hold", 4);
        for (const [amount, start, end, ramp] of holds) {
          if (Math.abs(amount!) > limit * 1.5) errors.push(`${label}[${idx}].${chName}.hold amount out of bounds`);
          if (ramp! <= 0 || ramp! * 2 > end! - start! + 1e-9 || start! < -0.5 || end! > seconds + 0.001) {
            errors.push(`${label}[${idx}].${chName}.hold ramp/window invalid`);
          }
        }
        const turns = validateEvents("turn", 3);
        if (turns.length > 0) {
          if (chName !== "r") errors.push(`${label}[${idx}].${chName}.turn only valid on rotation channel r`);
          const total = turns.reduce((sum, [amount]) => sum + amount!, 0);
          const symmetric = Array.from({ length: 12 }, (_, k) => 360 / (k + 1)).some(
            (unit) => Math.abs(total / unit - Math.round(total / unit)) < 1e-4,
          );
          if (total === 0 || !symmetric) errors.push(`${label}[${idx}].r.turn total must equal a whole turn or 360/n (n<=12)`);
          for (const [, start, end] of turns) {
            if (start! < -0.5 || end! <= start! || end! > seconds + 0.001) errors.push(`${label}[${idx}].${chName}.turn window invalid for ${seconds}s`);
          }
        }

        if (ch.follow !== undefined) {
          const follow = safeFollowReference(ch.follow);
          if (!follow) {
            errors.push(`${label}[${idx}].${chName}.follow must reference a valid layer/channel`);
          } else {
            const [leaderIdx, leaderCh] = follow;
            if (leaderIdx > idx) {
              errors.push(`${label}[${idx}].${chName}.follow leader (${leaderIdx}) out of order`);
            } else if (leaderIdx === idx && RIG_CHANNELS.indexOf(leaderCh) >= RIG_CHANNELS.indexOf(chName)) {
              errors.push(`${label}[${idx}].${chName}.follow self-reference must target an earlier channel`);
            }
          }
        }
        if (ch.gain !== undefined && (typeof ch.gain !== "number" || !Number.isFinite(ch.gain) || Math.abs(ch.gain) > 4)) {
          errors.push(`${label}[${idx}].${chName}.gain must be finite and within [-4, 4]`);
        }
        if (ch.relative !== undefined && typeof ch.relative !== "boolean") errors.push(`${label}[${idx}].${chName}.relative must be boolean`);
        if (ch.spring !== undefined && !safeSpringParameters(ch.spring)) {
          errors.push(`${label}[${idx}].${chName}.spring requires positive finite [freqHz, dampingRatio]`);
        }
      }
    });
  };

  validateTrackList(motion.outline, "motion.outline");
  if (motion.solid !== undefined) validateTrackList(motion.solid, "motion.solid");

  if (motion.sound !== undefined) {
    if (!Array.isArray(motion.sound)) {
      errors.push("motion.sound must be an array");
    } else if (motion.sound.length > MAX_FOLEY_STRIKES) {
      errors.push(`motion.sound exceeds the ${MAX_FOLEY_STRIKES}-strike limit`);
    } else {
      motion.sound.forEach((candidate, idx) => {
        if (!isRecord(candidate) || typeof candidate.m !== "string" || !FOLEY_MATERIALS.includes(candidate.m as FoleyMaterial) ||
            typeof candidate.t !== "number" || !Number.isFinite(candidate.t) || candidate.t < 0 || candidate.t > seconds ||
            typeof candidate.v !== "number" || !Number.isFinite(candidate.v) || candidate.v < 0.05 || candidate.v > 1.5 ||
            (candidate.p !== undefined && (typeof candidate.p !== "number" || !Number.isFinite(candidate.p) || candidate.p < 0.5 || candidate.p > 2))) {
          errors.push(`motion.sound[${idx}] has invalid material, onset, velocity, or pitch`);
        }
      });
    }
  }

  if (motion.dir !== undefined && (!finiteTuple(motion.dir, 2) || (motion.dir as number[]).some((value) => Math.abs(value) > 1))) {
    errors.push("motion.dir must contain two finite values in [-1, 1]");
  }
  return { valid: errors.length === 0, errors };
}

export function validateSvgCraftIconSpec(input: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isRecord(input)) return { valid: false, errors: ["icon spec must be an object"] };
  for (const field of ["id", "name", "category"] as const) {
    if (typeof input[field] !== "string" || !input[field].trim() || input[field].length > 256) {
      errors.push(`${field} must be a non-empty string no longer than 256 characters`);
    }
  }

  if (!isRecord(input.svg)) {
    errors.push("svg must be a variant map");
  } else {
    const variants = Object.entries(input.svg);
    if (variants.length === 0) errors.push("svg must define at least one variant");
    for (const [variant, rawArt] of variants) {
      if (!SVG_ICON_VARIANTS.includes(variant as SvgIconVariant)) {
        errors.push(`svg contains unsupported variant ${variant}`);
        continue;
      }
      if (!isRecord(rawArt)) {
        errors.push(`svg.${variant} must be an artwork object`);
        continue;
      }
      const art = rawArt;
      if (art.rawMarkup !== undefined && (typeof art.rawMarkup !== "string" || art.rawMarkup.length > MAX_SVG_FRAGMENT_LENGTH)) {
        errors.push(`svg.${variant}.rawMarkup must be a string within the size limit`);
      }
      if (art.layers !== undefined) {
        if (!Array.isArray(art.layers) || art.layers.length > MAX_ICON_RIG_LAYERS) {
          errors.push(`svg.${variant}.layers must be an array of at most ${MAX_ICON_RIG_LAYERS} layers`);
        } else {
          art.layers.forEach((candidate, idx) => {
            if (!isRecord(candidate)) {
              errors.push(`svg.${variant}.layers[${idx}] must be an object`);
              return;
            }
            const origin = candidate.origin;
            const validOrigin = Array.isArray(origin) && origin.length === 2 && origin.every((value) =>
              typeof value === "number" && Number.isFinite(value) && value >= -12 && value <= 36);
            if (typeof candidate.layer !== "number" || !Number.isInteger(candidate.layer) || candidate.layer < 0 || candidate.layer >= MAX_ICON_RIG_LAYERS ||
                typeof candidate.parent !== "number" || !Number.isInteger(candidate.parent) || candidate.parent < -1 || candidate.parent >= candidate.layer ||
                !validOrigin || typeof candidate.inner !== "string" || candidate.inner.length > MAX_SVG_FRAGMENT_LENGTH) {
              errors.push(`svg.${variant}.layers[${idx}] has an invalid layer index, parent, origin, or markup`);
            }
          });
        }
      }
      if (art.rawMarkup === undefined && art.layers === undefined) errors.push(`svg.${variant} needs rawMarkup or layers`);
      if (art.mass !== undefined) {
        if (!Array.isArray(art.mass) || art.mass.length > MAX_ICON_RIG_LAYERS || art.mass.some((point) => !finiteTuple(point, 3))) {
          errors.push(`svg.${variant}.mass must contain at most ${MAX_ICON_RIG_LAYERS} finite [x, y, area] tuples`);
        }
      }
    }
  }

  if (!isRecord(input.motion)) errors.push("motion must be an object");
  else errors.push(...validateMotionSpec(input.motion as unknown as SvgCraftMotionSpec).errors);
  return { valid: errors.length === 0, errors };
}

export interface BakedChannelSeries {
  values: Float64Array;
  rest: number;
}

export type BakedRigLayers = Array<Partial<Record<RigChannelName, BakedChannelSeries>>>;

/**
 * Bakes every channel of every rigged layer at 120 Hz using 4x substepped damped spring integration.
 */
export function bakeSpringRigMotion(layers: SvgCraftLayerRig[], ms: number): BakedRigLayers {
  const durationMs = clamp(Number.isFinite(ms) ? ms : 1000, 100, 5000);
  const count = Math.round((durationMs / 1000) * RIG_RATE_HZ) + 1;
  const times = Array.from({ length: count }, (_, i) => i / RIG_RATE_HZ);
  const safeLayers = Array.isArray(layers) ? layers.slice(0, MAX_ICON_RIG_LAYERS) : [];
  const result: BakedRigLayers = safeLayers.map(() => ({}));

  safeLayers.forEach((candidate, idx) => {
    const layer: Record<string, unknown> = isRecord(candidate) ? candidate : {};
    const channels: Record<string, unknown> = isRecord(layer.channels) ? layer.channels : {};
    for (const chName of RIG_CHANNELS) {
      const rawChannel = channels[chName];
      if (!isRecord(rawChannel)) continue;
      const pushEvents = safeMotionTuples(rawChannel.push, 3);
      const holdEvents = safeMotionTuples(rawChannel.hold, 4);
      const turnEvents = safeMotionTuples(rawChannel.turn, 3);
      const follow = safeFollowReference(rawChannel.follow);
      const spring = safeSpringParameters(rawChannel.spring);
      const gain = typeof rawChannel.gain === "number" && Number.isFinite(rawChannel.gain) ? clamp(rawChannel.gain, -4, 4) : 1;
      let drive: Float64Array;
      if (follow) {
        const [leaderIdx, leaderCh] = follow;
        const leaderSeries = result[leaderIdx]?.[leaderCh]?.values ?? new Float64Array(count);
        drive = Float64Array.from(leaderSeries, (v) => v * gain);
      } else {
        drive = Float64Array.from(times, (t) => {
          const pushes = pushEvents.reduce((sum, [amount, start, end]) => sum + amount! * smoothBump(t, start!, end!), 0);
          const holds = holdEvents.reduce((sum, [amount, start, end, ramp]) => sum + amount! * smoothPlateau(t, start!, end!, ramp!), 0);
          const turns = turnEvents.reduce((sum, [amount, start, end]) => sum + amount! * smoothStep(t, start!, end!), 0);
          return pushes + holds + turns;
        });
      }

      let values = spring ? solveDampedSpring(drive, spring[0], spring[1]) : drive;
      let rest = follow ? 0 : turnEvents.reduce((sum, [amount]) => sum + amount!, 0);

      if (follow) {
        const [leaderIdx, leaderCh] = follow;
        const leader = result[leaderIdx]?.[leaderCh];
        rest = (leader?.rest ?? 0) * gain;
        if (rawChannel.relative === true && leader) {
          values = Float64Array.from(values, (v, i) => v - (leader.values[i] ?? 0));
          rest -= leader.rest;
        }
      }

      result[idx]![chName] = { values, rest };
    }
  });

  return result;
}

/**
 * Computes maximum normalized displacement residue at animation end. Values under
 * `~0.15` indicate smooth spring convergence back to the rest pose without snapping.
 */
export function computeMotionResidue(baked: BakedRigLayers): number {
  const scales: Record<RigChannelName, number> = { x: 1, y: 1, r: 1 / 6, sq: 12, s: 12, o: 4 };
  let worst = 0;
  for (const channels of baked) {
    for (const chName of RIG_CHANNELS) {
      const series = channels[chName];
      if (!series || series.values.length === 0) continue;
      const last = series.values[series.values.length - 1] ?? 0;
      worst = Math.max(worst, Math.abs(last - series.rest) * scales[chName]);
    }
  }
  return Number(worst.toFixed(4));
}

export interface LayerPose {
  x: number;
  y: number;
  r: number;
  sx: number;
  sy: number;
  o: number;
}

export function poseOfBakedLayer(channels: Partial<Record<RigChannelName, BakedChannelSeries>>, sampleIdx: number): LayerPose {
  const val = (name: RigChannelName) => channels[name]?.values[sampleIdx] ?? 0;
  const sq = val("sq");
  const s = 1 + val("s");
  return {
    x: val("x"),
    y: val("y"),
    r: val("r"),
    sx: s * (1 + sq),
    sy: s * (1 - sq),
    o: clamp(1 + val("o"), 0, 1),
  };
}

/**
 * Emits 60 Hz Web Animations keyframes for a baked rig layer, ending cleanly at its rest pose.
 */
export function keyframesOfSpringLayer(
  channels: Partial<Record<RigChannelName, BakedChannelSeries>>,
): SvgCraftKeyframe[] {
  const present = RIG_CHANNELS.filter((c) => Boolean(channels[c]));
  if (present.length === 0) return [];
  const count = channels[present[0]!]!.values.length;
  const frames: SvgCraftKeyframe[] = [];
  for (let i = 0; i < count; i += 2) {
    const last = i + 2 >= count;
    const pose: LayerPose = last
      ? { x: 0, y: 0, r: channels.r?.rest ?? 0, sx: 1, sy: 1, o: 1 }
      : poseOfBakedLayer(channels, i);
    const tx = ((pose.x / 24) * 100).toFixed(3);
    const ty = ((pose.y / 24) * 100).toFixed(3);
    frames.push({
      offset: last ? 1 : Number((i / Math.max(1, count - 1)).toFixed(4)),
      transform: `translate(${tx}%, ${ty}%) rotate(${pose.r.toFixed(3)}deg) scale(${pose.sx.toFixed(4)}, ${pose.sy.toFixed(4)})`,
      opacity: Number(pose.o.toFixed(4)),
    });
    if (last) break;
  }
  return frames;
}

type Affine2D = [number, number, number, number, number, number];

function localAffine(pose: LayerPose, ox: number, oy: number): Affine2D {
  const rad = (pose.r * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const a = c * pose.sx;
  const b = s * pose.sx;
  const d0 = -s * pose.sy;
  const d1 = c * pose.sy;
  return [a, b, d0, d1, ox + pose.x - (a * ox + d0 * oy), oy + pose.y - (b * ox + d1 * oy)];
}

function composeAffine(m1: Affine2D, m2: Affine2D): Affine2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

export interface SpatialMotionPath {
  stepSec: number;
  times: number[];
  dx: number[];
  dy: number[];
  grow: number[];
}

/**
 * Computes travel-weighted mass trajectory across the 24x24 grid at 60 Hz.
 */
export function computeSpatialSoundPath(
  motion: SvgCraftMotionSpec,
  variant: SvgIconVariant = "outline",
  overrideMass?: Array<[number, number, number]>,
): SpatialMotionPath {
  const requestedLayers = variantMotionFamily(variant) === "solid" && motion.solid ? motion.solid : motion.outline;
  const layers = Array.isArray(requestedLayers) ? requestedLayers.slice(0, MAX_ICON_RIG_LAYERS) : [];
  const durationMs = safeMotionDurationMs(motion);
  const baked = bakeSpringRigMotion(layers, durationMs);
  const count = Math.round((durationMs / 1000) * RIG_RATE_HZ) + 1;
  const step = 2;
  const points = layers.map((layer, idx) => overrideMass?.[idx] ?? layer.mass ?? (idx === 0 ? [12, 12, 100] : [layer.ox, layer.oy, 10]));

  const sampleIndices: number[] = [];
  for (let i = 0; i < count; i += step) sampleIndices.push(i);
  if (sampleIndices[sampleIndices.length - 1] !== count - 1) sampleIndices.push(count - 1);

  const tracks = layers.map(() => [] as Array<[number, number, number]>);
  for (const i of sampleIndices) {
    const matrices: Affine2D[] = [];
    const resolveMatrix = (idx: number): Affine2D => {
      if (matrices[idx]) return matrices[idx]!;
      const layer = layers[idx]!;
      const own = localAffine(poseOfBakedLayer(baked[idx]!, i), layer.ox, layer.oy);
      const composed = layer.parent >= 0 && layer.parent < idx ? composeAffine(resolveMatrix(layer.parent), own) : own;
      matrices[idx] = composed;
      return composed;
    };
    layers.forEach((_, idx) => {
      const [a, b, c, d, e, f] = resolveMatrix(idx);
      const [px = 12, py = 12] = points[idx] ?? [];
      const scale = Math.sqrt(Math.max(0.01, Math.abs(a * d - b * c)));
      tracks[idx]!.push([a * px + c * py + e, b * px + d * py + f, scale]);
    });
  }

  const travel = tracks.map((track) =>
    Math.max(0, ...track.map(([x, y, s]) => Math.hypot(x - track[0]![0], y - track[0]![1]) + 6 * Math.abs(s - 1))),
  );
  const maxTravel = Math.max(1e-6, ...travel);
  const weights = points.map((pt, idx) => Math.max(pt?.[2] ?? 10, 1) * (1 + (3 * (travel[idx] ?? 0)) / maxTravel));
  const totalWeight = Math.max(1e-6, weights.reduce((a, b) => a + b, 0));

  return {
    stepSec: step / RIG_RATE_HZ,
    times: sampleIndices.map((i) => Number((i / RIG_RATE_HZ).toFixed(4))),
    dx: sampleIndices.map(
      (_, n) => tracks.reduce((sum, tr, k) => sum + weights[k]! * (tr[n]![0] - tr[0]![0]), 0) / totalWeight,
    ),
    dy: sampleIndices.map(
      (_, n) => tracks.reduce((sum, tr, k) => sum + weights[k]! * (tr[n]![1] - tr[0]![1]), 0) / totalWeight,
    ),
    grow: sampleIndices.map(
      (_, n) => tracks.reduce((sum, tr, k) => sum + weights[k]! * tr[n]![2], 0) / totalWeight,
    ),
  };
}

/**
 * Converts a 24x24 displacement trajectory into 3D Web Audio listener coordinates.
 */
export function computeSpatialStereoCurve(path: SpatialMotionPath): SvgCraftSpatialPoint[] {
  const peak = Math.max(0, ...path.dx.map((x, i) => Math.hypot(x, path.dy[i] ?? 0)));
  const gain = peak < 0.05 ? 0 : Math.min(Math.max(9, 8 / peak), 45 / peak);
  return path.times.map((t, i) => {
    const azDeg = clamp((path.dx[i] ?? 0) * gain, -50, 50);
    const elDeg = clamp(-(path.dy[i] ?? 0) * gain * 0.8, -35, 35);
    const distance = clamp(1 / Math.pow(Math.max(0.25, path.grow[i] ?? 1), 2.2), 0.5, 1.8);
    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    return {
      t,
      x: Number((Math.sin(az) * Math.cos(el) * distance).toFixed(4)),
      y: Number((Math.sin(el) * distance).toFixed(4)),
      z: Number((-Math.cos(az) * Math.cos(el) * distance).toFixed(4)),
      azimuthDeg: Number(azDeg.toFixed(2)),
      elevationDeg: Number(elDeg.toFixed(2)),
      distance: Number(distance.toFixed(3)),
    };
  });
}

// ---------------------------------------------------------------------------
// Physically Modeled 21-Material Resonant Foley & 3D Stereo Stage Synthesizer
// ---------------------------------------------------------------------------

interface FoleyVoiceModel {
  attack: number;
  texture: number;
  tail: number;
  level: number;
  voice: (t: number, noise: number, pitch: number) => number;
}

function sumModes(t: number, modes: ReadonlyArray<readonly [number, number, number]>): number {
  let sum = 0;
  for (const [hz, gain, decay] of modes) {
    sum += gain * Math.exp(-t / decay) * Math.sin(TAU * hz * t);
  }
  return sum;
}

function expGlidePhase(t: number, fromHz: number, toHz: number, tauSec: number): number {
  return TAU * (toHz * t + (fromHz - toHz) * tauSec * (1 - Math.exp(-t / tauSec)));
}

export const SFX_MATERIAL_MODELS: Record<FoleyMaterial, FoleyVoiceModel> = {
  wood: {
    attack: 0.0015,
    texture: 0.55,
    tail: 0.2,
    level: 1,
    voice: (t, n, p) => sumModes(t * p, [[392, 0.75, 0.045], [655, 0.4, 0.03], [1046, 0.22, 0.018], [1580, 0.09, 0.011]]) + 0.32 * n * Math.exp(-t / 0.003),
  },
  brass: {
    attack: 0.002,
    texture: 0.4,
    tail: 1,
    level: 0.68,
    voice: (t, n, p) => sumModes(t * p, [[620, 0.42, 0.3], [623, 0.26, 0.26], [1240, 0.22, 0.2], [1612, 0.17, 0.14], [2050, 0.07, 0.085]]) + 0.12 * n * Math.exp(-t / 0.004),
  },
  glass: {
    attack: 0.0012,
    texture: 0.55,
    tail: 0.4,
    level: 0.55,
    voice: (t, n, p) => sumModes(t * p, [[1180, 0.5, 0.09], [1188, 0.2, 0.075], [2620, 0.12, 0.04]]) + 0.14 * n * Math.exp(-t / 0.0015),
  },
  metal: {
    attack: 0.0008,
    texture: 0.65,
    tail: 0.13,
    level: 0.8,
    voice: (t, n, p) => sumModes(t * p, [[420, 0.28, 0.028], [740, 0.45, 0.02], [1180, 0.28, 0.012], [1890, 0.1, 0.007]]) + 0.32 * n * Math.exp(-t / 0.002),
  },
  plastic: {
    attack: 0.001,
    texture: 0.65,
    tail: 0.12,
    level: 0.95,
    voice: (t, n, p) => sumModes(t * p, [[660, 0.55, 0.022], [1190, 0.27, 0.013], [1880, 0.09, 0.007]]) + 0.36 * n * Math.exp(-t / 0.0025),
  },
  paper: {
    attack: 0.001,
    texture: 0.45,
    tail: 0.08,
    level: 0.85,
    voice: (t, n, p) => sumModes(t * p, [[520, 0.35, 0.012], [980, 0.17, 0.007]]) + 0.3 * n * Math.exp(-t / 0.004),
  },
  cardboard: {
    attack: 0.003,
    texture: 0.38,
    tail: 0.2,
    level: 1,
    voice: (t, n, p) => sumModes(t * p, [[210, 0.65, 0.04], [470, 0.3, 0.028], [880, 0.14, 0.014]]) + 0.34 * n * Math.exp(-t / 0.01),
  },
  cloth: {
    attack: 0.002,
    texture: 0.24,
    tail: 0.1,
    level: 1,
    voice: (t, n, p) => Math.exp(-t / 0.032) * Math.sin(TAU * 170 * p * t) + sumModes(t * p, [[380, 0.12, 0.015]]) + 0.12 * n * Math.exp(-t / 0.004),
  },
  bubble: {
    attack: 0.002,
    texture: 0.55,
    tail: 0.18,
    level: 0.8,
    voice: (t, n, p) => {
      const ph = expGlidePhase(t, 530 * p, 560 * p, 0.02);
      return Math.exp(-t / 0.045) * (Math.sin(ph) + 0.25 * Math.sin(2 * ph)) + 0.14 * n * Math.exp(-t / 0.002);
    },
  },
  water: {
    attack: 0.002,
    texture: 0.3,
    tail: 0.18,
    level: 0.75,
    voice: (t, n, p) => {
      const ph = expGlidePhase(t, 600 * p, 640 * p, 0.02);
      return Math.exp(-t / 0.04) * Math.sin(ph) + 0.08 * n * Math.exp(-t / 0.003);
    },
  },
  air: {
    attack: 0.002,
    texture: 0.22,
    tail: 0.12,
    level: 0.75,
    voice: (t, n, p) => {
      const ph = expGlidePhase(t, 330 * p, 300 * p, 0.025);
      return Math.exp(-t / 0.03) * (Math.sin(ph) + 0.1 * Math.sin(2 * ph)) + 0.12 * n * Math.exp(-t / 0.01);
    },
  },
  heartbeat: {
    attack: 0.006,
    texture: 0.09,
    tail: 0.3,
    level: 1,
    voice: (t, n, p) => {
      const ph = expGlidePhase(t, 96 * p, 88 * p, 0.033);
      return 0.83 * Math.exp(-t / 0.052) * Math.sin(ph) + 0.37 * Math.exp(-t / 0.039) * Math.sin(ph * 2.06) + 0.18 * Math.exp(-t / 0.027) * Math.sin(ph * 3.45) + 0.2 * n * Math.exp(-t / 0.025);
    },
  },
  rubber: {
    attack: 0.002,
    texture: 0.32,
    tail: 0.2,
    level: 1,
    voice: (t, n, p) => Math.exp(-t / 0.04) * Math.sin(expGlidePhase(t, 205 * p, 190 * p, 0.02)) + sumModes(t * p, [[520, 0.15, 0.02]]) + 0.25 * n * Math.exp(-t / 0.01),
  },
  tick: {
    attack: 0.0006,
    texture: 0.7,
    tail: 0.06,
    level: 0.7,
    voice: (t, n, p) => sumModes(t * p, [[640, 0.25, 0.01], [880, 0.45, 0.012], [1320, 0.2, 0.006]]) + 0.34 * n * Math.exp(-t / 0.0015),
  },
  coin: {
    attack: 0.001,
    texture: 0.4,
    tail: 0.45,
    level: 0.5,
    voice: (t, n, p) => sumModes(t * p, [[1320, 0.45, 0.13], [1328, 0.2, 0.11], [1980, 0.2, 0.08]]) + 0.12 * n * Math.exp(-t / 0.002),
  },
  shutter: {
    attack: 0.0008,
    texture: 0.28,
    tail: 0.14,
    level: 0.8,
    voice: (t, n, p) => {
      const click = (u: number) =>
        u < 0 ? 0 : sumModes(u * p, [[860, 0.4, 0.008], [1450, 0.24, 0.005]]) + 0.25 * n * Math.exp(-u / 0.0025);
      return click(t) + 0.7 * click(t - 0.048) + 0.08 * n * Math.exp(-Math.pow((t - 0.024) / 0.016, 2));
    },
  },
  spring: {
    attack: 0.002,
    texture: 0.25,
    tail: 0.3,
    level: 0.65,
    voice: (t, n, p) =>
      Math.exp(-t / 0.09) * Math.sin(TAU * 260 * p * t + 0.25 * Math.sin(TAU * 14 * t) * Math.exp(-t / 0.08)) + 0.08 * n * Math.exp(-t / 0.005),
  },
  blip: {
    attack: 0.002,
    texture: 0.7,
    tail: 0.12,
    level: 0.55,
    voice: (t, n, p) =>
      Math.exp(-t / 0.03) * (Math.sin(TAU * 780 * p * t) + 0.22 * Math.sin(TAU * 1560 * p * t)) + 0.16 * n * Math.exp(-t / 0.0015),
  },
  stone: {
    attack: 0.001,
    texture: 0.4,
    tail: 0.13,
    level: 1,
    voice: (t, n, p) => sumModes(t * p, [[290, 0.6, 0.03], [690, 0.3, 0.015], [1380, 0.13, 0.008]]) + 0.38 * n * Math.exp(-t / 0.004),
  },
  leaf: {
    attack: 0.0008,
    texture: 0.45,
    tail: 0.05,
    level: 0.55,
    voice: (t, n, p) => sumModes(t * p, [[760, 0.22, 0.009], [1150, 0.3, 0.006], [1720, 0.16, 0.004]]) + 0.22 * n * Math.exp(-t / 0.0015),
  },
  felt: {
    attack: 0.004,
    texture: 0.22,
    tail: 0.11,
    level: 0.9,
    voice: (t, n, p) => sumModes(t * p, [[246.94, 0.72, 0.036], [493.88, 0.12, 0.02]]) + 0.18 * n * Math.exp(-t / 0.006),
  },
};

export function seedOfIconId(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function mulberryPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return (((x ^ (x >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

function safeFoleyStrikes(strikes: unknown): SvgCraftSoundStrike[] {
  if (!Array.isArray(strikes)) return [];
  return strikes.slice(0, MAX_FOLEY_STRIKES).filter((candidate): candidate is SvgCraftSoundStrike =>
    isRecord(candidate) && typeof candidate.m === "string" && FOLEY_MATERIALS.includes(candidate.m as FoleyMaterial) &&
    typeof candidate.t === "number" && Number.isFinite(candidate.t) && candidate.t >= 0 && candidate.t <= MAX_FOLEY_ONSET_SEC &&
    typeof candidate.v === "number" && Number.isFinite(candidate.v) && candidate.v >= 0.05 && candidate.v <= 1.5 &&
    (candidate.p === undefined || (typeof candidate.p === "number" && Number.isFinite(candidate.p) && candidate.p >= 0.5 && candidate.p <= 2)),
  );
}

export function normalizeFoleyCue(samples: Float32Array, rate = FOLEY_SAMPLE_RATE): Float32Array {
  if (samples.length === 0) return samples;
  const win = Math.max(1, Math.round(0.025 * rate));
  let peak = 0;
  let rolling = 0;
  let maxEnergy = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    peak = Math.max(peak, Math.abs(v));
    rolling += v * v;
    if (i >= win) {
      const old = samples[i - win] ?? 0;
      rolling -= old * old;
    }
    maxEnergy = Math.max(maxEnergy, rolling);
  }
  if (peak <= 1e-8) return samples;
  const rms = Math.sqrt(Math.max(1e-12, maxEnergy / win));
  const gain = Math.min(0.145 / peak, 0.078 / rms);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = (samples[i] ?? 0) * gain;
  return out;
}

/**
 * Synthesizes normalized mono cue samples for a strike list.
 */
export function renderMonoFoleyCue(
  strikes: SvgCraftSoundStrike[],
  seed: number,
  rate = FOLEY_SAMPLE_RATE,
): Float32Array {
  const safeStrikes = safeFoleyStrikes(strikes);
  if (!safeStrikes.length) return new Float32Array(0);
  const safeRate = Number.isFinite(rate) ? clamp(rate, 8000, 96000) : FOLEY_SAMPLE_RATE;
  const detune = 0.97 + (((seed >>> 3) & 255) / 255) * 0.06;
  const end = Math.max(...safeStrikes.map((s) => s.t + (SFX_MATERIAL_MODELS[s.m]?.tail ?? 0.2)));
  const samples = new Float32Array(Math.max(1, Math.ceil((end + 0.06) * safeRate)));

  safeStrikes.forEach((strike, idx) => {
    const model = SFX_MATERIAL_MODELS[strike.m] ?? SFX_MATERIAL_MODELS.wood;
    const rand = mulberryPrng(seed + 4821 * (idx + 1));
    const pitch = clamp(Math.pow(strike.p ?? 1, 0.55), 0.8, 1.26) * detune;
    const level = (strike.v ?? 1) * model.level;
    const start = Math.max(0, Math.round(strike.t * safeRate));
    const stop = Math.min(samples.length, start + Math.ceil(model.tail * safeRate));
    let contact = 0;
    for (let i = start; i < stop; i++) {
      const t = (i - start) / safeRate;
      contact += model.texture * (rand() - contact);
      const fade = Math.min(1, (stop - i) / (0.015 * safeRate));
      samples[i] = (samples[i] ?? 0) + level * (1 - Math.exp(-t / model.attack)) * model.voice(t, contact, pitch) * fade;
    }
  });

  // Two gentle 6 kHz low-pass smoothing passes + 4 short room reflections
  const smoothing = Math.exp((-TAU * 6000) / safeRate);
  for (let pass = 0; pass < 2; pass++) {
    let prev = 0;
    for (let i = 0; i < samples.length; i++) {
      prev = (samples[i] ?? 0) * (1 - smoothing) + prev * smoothing;
      samples[i] = prev;
    }
  }
  const dry = samples.slice();
  const dark = Math.exp((-TAU * 2500) / safeRate);
  for (const [ms, gain] of [
    [9, 0.16],
    [15, 0.11],
    [23, 0.07],
    [31, 0.04],
  ] as const) {
    const offset = Math.round((ms / 1000) * safeRate);
    let prev = 0;
    for (let i = offset; i < samples.length; i++) {
      prev = (dry[i - offset] ?? 0) * (1 - dark) + prev * dark;
      samples[i] = (samples[i] ?? 0) + gain * prev;
    }
  }
  samples[samples.length - 1] = 0;
  return normalizeFoleyCue(samples, safeRate);
}

/**
 * Spatializes mono cue across stereo channels along the icon's moving mass trajectory,
 * applying ITD micro-delay, air absorption filtering, distance attenuation & room width.
 */
export function renderStereoFoleySamples(
  spec: SvgCraftIconSpec,
  variant: SvgIconVariant = "outline",
  rate = FOLEY_SAMPLE_RATE,
): SvgCraftStereoBuffer {
  const safeRate = Number.isFinite(rate) ? clamp(rate, 8000, 96000) : FOLEY_SAMPLE_RATE;
  const strikes = safeFoleyStrikes(spec.motion?.sound);
  const mono = renderMonoFoleyCue(strikes, seedOfIconId(spec.id), safeRate);
  if (mono.length === 0) {
    return {
      sampleRate: safeRate,
      durationMs: 0,
      frameCount: 0,
      stereoWidth: 0,
      peakPan: 0,
      left: new Float32Array(0),
      right: new Float32Array(0),
    };
  }

  const totalVel = strikes.reduce((sum, s) => sum + (s.v ?? 1), 0) || 1;
  const stereoWidth = strikes.reduce((sum, s) => sum + (FOLEY_STEREO_WIDTHS[s.m] ?? 0.2) * (s.v ?? 1), 0) / totalVel;
  const path = computeSpatialSoundPath(spec.motion, variant, spec.svg[variant]?.mass);
  const curve = computeSpatialStereoCurve(path);

  const sampleCurveAt = (sec: number): [number, number] => {
    if (curve.length === 0) return [0, 1];
    const index = sec / path.stepSec;
    const last = curve.length - 1;
    const lo = clamp(Math.floor(index), 0, last);
    const hi = Math.min(last, lo + 1);
    const mix = clamp(index - lo, 0, 1);
    const a = curve[lo]!;
    const b = curve[hi]!;
    const x = a.x + (b.x - a.x) * mix;
    const y = a.y + (b.y - a.y) * mix;
    const z = a.z + (b.z - a.z) * mix;
    const dist = Math.max(0.3, Math.hypot(x, y, z));
    return [clamp((1.6 * x) / dist, -0.92, 0.92), dist];
  };

  // Travel-lead lookahead for `air` cues so aerodynamic sounds pan toward target landing zone
  const airTargets = strikes
    .filter((s) => s.m === "air")
    .map((s) => {
      let bestT = s.t;
      let maxAbsPan = -1;
      for (let t = s.t; t <= s.t + 0.4; t += path.stepSec) {
        const [p] = sampleCurveAt(t);
        if (Math.abs(p) > maxAbsPan) {
          maxAbsPan = Math.abs(p);
          bestT = t;
        }
      }
      return { from: s.t, to: s.t + 0.12, at: bestT };
    });

  const itd = 0.00045 * safeRate;
  const echoL = Math.round(0.011 * safeRate);
  const echoR = Math.round(0.017 * safeRate);
  const length = mono.length + echoR + Math.ceil(itd) + 1;
  const left = new Float32Array(length);
  const right = new Float32Array(length);

  const sampleAt = (idx: number) => (idx >= 0 && idx < mono.length ? mono[idx] ?? 0 : 0);
  const interpAt = (pos: number) => {
    const idx = Math.floor(pos);
    const mix = pos - idx;
    return sampleAt(idx) * (1 - mix) + sampleAt(idx + 1) * mix;
  };

  let softL = 0;
  let softR = 0;
  let peakPan = 0;
  for (let i = 0; i < length; i++) {
    const t = i / safeRate;
    const tgt = airTargets.find((e) => t >= e.from && t < e.to);
    const [pan, dist] = sampleCurveAt(tgt ? tgt.at : t);
    if (Math.abs(pan) > Math.abs(peakPan)) peakPan = pan;

    const angle = ((pan + 1) * Math.PI) / 4;
    const near = clamp(Math.pow(dist, -0.7), 0.65, 1.25);
    const gainL = Math.cos(angle) * 1.15 * near;
    const gainR = Math.sin(angle) * 1.15 * near;
    const delay = Math.abs(pan) * itd;
    const dirL = interpAt(i - (pan > 0 ? delay : 0));
    const dirR = interpAt(i - (pan < 0 ? delay : 0));
    const spread = stereoWidth * 0.5 * near * (1 - 0.5 * Math.abs(pan));

    const l = gainL * dirL + spread * sampleAt(i - echoL);
    const r = gainR * dirR + spread * sampleAt(i - echoR);
    const open = clamp(1 - (dist - 0.8) * 0.55, 0.35, 1);
    softL += open * (l - softL);
    softR += open * (r - softR);
    left[i] = softL;
    right[i] = softR;
  }

  const fade = Math.min(length, Math.round(0.006 * safeRate));
  for (let k = 0; k < fade; k++) {
    const g = k / fade;
    left[length - 1 - k] = (left[length - 1 - k] ?? 0) * g;
    right[length - 1 - k] = (right[length - 1 - k] ?? 0) * g;
  }

  return {
    sampleRate: safeRate,
    durationMs: Math.round((length / safeRate) * 1000),
    frameCount: length,
    stereoWidth: Number(stereoWidth.toFixed(3)),
    peakPan: Number(peakPan.toFixed(3)),
    left,
    right,
  };
}

// ---------------------------------------------------------------------------
// 5-Style SVG Builder & Auto-Variant Derivation (Outline/Solid/Duotone/Glass/Tonal)
// ---------------------------------------------------------------------------

function originPct(ox: number, oy: number): string {
  return `${((ox / 24) * 100).toFixed(2)}% ${((oy / 24) * 100).toFixed(2)}%`;
}

function renderRigLayersMarkup(fragments: SvgCraftLayerFragment[]): string {
  if (!Array.isArray(fragments)) return "";
  const childrenByParent = new Map<number, SvgCraftLayerFragment[]>();
  const seenLayers = new Set<number>();
  const safeFragments: SvgCraftLayerFragment[] = [];

  for (const candidate of fragments.slice(0, MAX_ICON_RIG_LAYERS)) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) continue;
    const fragment = candidate as SvgCraftLayerFragment;
    const { layer, parent, origin, inner } = fragment;
    if (
      typeof layer !== "number" || !Number.isInteger(layer) || layer < 0 || layer >= MAX_ICON_RIG_LAYERS || seenLayers.has(layer) ||
      typeof parent !== "number" || !Number.isInteger(parent) || parent < -1 || parent >= layer ||
      !Array.isArray(origin) || origin.length < 2 || !origin.slice(0, 2).every((v) => typeof v === "number" && Number.isFinite(v) && v >= -12 && v <= 36) ||
      typeof inner !== "string" || inner.length > MAX_SVG_FRAGMENT_LENGTH
    ) continue;
    seenLayers.add(layer);
    safeFragments.push({ layer, parent, origin: [origin[0], origin[1]], inner });
  }

  for (const frag of safeFragments) {
    const list = childrenByParent.get(frag.parent) ?? [];
    list.push(frag);
    childrenByParent.set(frag.parent, list);
  }
  const renderNode = (parentIdx: number): string => {
    const children = childrenByParent.get(parentIdx) ?? [];
    return children
      .map((frag) => {
        const inner = sanitizeSvgFragment(frag.inner);
        const nested = renderNode(frag.layer);
        const origin = escapeAttr(originPct(frag.origin[0], frag.origin[1]));
        return `<g data-rig-layer="${frag.layer}" style="transform-box:view-box;transform-origin:${origin}">${inner}${nested}</g>`;
      })
      .join("");
  };
  return renderNode(-1);
}

/**
 * Automatically derives missing style variants (`duotone`, `tonal`, `glass`) from
 * `outline` / `solid` artwork so EVERY icon supports all 5 visual styles cleanly.
 */
function deriveVariantArt(
  spec: SvgCraftIconSpec,
  targetVariant: SvgIconVariant,
): { variant: SvgIconVariant; art: SvgCraftVariantArt; derived: boolean } {
  const direct = spec.svg[targetVariant];
  if (direct) return { variant: targetVariant, art: direct, derived: false };

  const outline = spec.svg.outline;
  const solid = spec.svg.solid;

  if (targetVariant === "duotone" && outline?.layers?.length) {
    return {
      variant: "duotone",
      derived: true,
      art: {
        mass: outline.mass,
        layers: outline.layers.map((frag, idx) => ({
          ...frag,
          inner:
            idx === 0
              ? `${frag.inner.replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="currentColor" fill-opacity="0.2" stroke="none"')}${frag.inner}`
              : frag.inner,
        })),
      },
    };
  }

  if (targetVariant === "tonal" && (solid?.layers?.length || outline?.layers?.length)) {
    const src = solid?.layers?.length ? solid : outline!;
    return {
      variant: "tonal",
      derived: true,
      art: {
        mass: src.mass,
        layers: src.layers?.map((frag, idx) => ({
          ...frag,
          inner:
            idx === 0
              ? frag.inner.replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="currentColor"')
              : frag.inner.replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="currentColor" fill-opacity="0.35"'),
        })),
      },
    };
  }

  if (targetVariant === "glass" && (solid?.layers?.length || outline?.layers?.length)) {
    const src = solid?.layers?.length ? solid : outline!;
    const primaryFrag = src.layers?.[0];
    const secondaryFrags = src.layers?.slice(1) ?? [];
    const primaryBody = sanitizeSvgFragment(primaryFrag?.inner ?? '<circle cx="12" cy="12" r="7"/>').replace(
      /fill="[^"]*"|stroke="[^"]*"|stroke-width="[^"]*"/g,
      "",
    );
    const secondaryMarkup = secondaryFrags.length
      ? renderRigLayersMarkup(
          secondaryFrags.map((f) => ({
            ...f,
            parent: -1,
            inner: sanitizeSvgFragment(f.inner).replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="currentColor" fill-opacity="0.72"'),
          })),
        )
      : "";
    const maskInner = primaryBody.replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="#fff"');
    const frostedBody = primaryBody.replace(/<(path|circle|rect|polygon|ellipse)\b/g, '<$1 fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9"');
    const ox = primaryFrag?.origin[0] ?? 12;
    const oy = primaryFrag?.origin[1] ?? 12;
    return {
      variant: "glass",
      derived: true,
      art: {
        mass: src.mass,
        rawMarkup:
          `<defs>` +
          `<mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:${originPct(ox, oy)}">${maskInner}</g></mask>` +
          `<linearGradient id="__ID_PREFIX__-g0" x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.48"/><stop offset="1" stop-color="currentColor" stop-opacity="0.22"/></linearGradient>` +
          `<linearGradient id="__ID_PREFIX__-rim" x1="12" y1="3" x2="12" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.88"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
          `<filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter>` +
          `</defs>` +
          secondaryMarkup +
          `<g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)">${secondaryMarkup}</g></g>` +
          `<g data-rig-layer="0" style="transform-box:view-box;transform-origin:${originPct(ox, oy)}">${frostedBody}</g>`,
      },
    };
  }

  const fallbackVariant = SVG_ICON_VARIANTS.find((v) => Boolean(spec.svg[v])) ?? "outline";
  return {
    variant: fallbackVariant,
    derived: true,
    art: spec.svg[fallbackVariant] ?? {
      layers: [{ layer: 0, parent: -1, origin: [12, 12], inner: '<circle cx="12" cy="12" r="8"/>' }],
    },
  };
}

/**
 * Resolves inner SVG markup for a requested variant with collision-safe `uid` prefixes.
 */
export function resolveVariantMarkup(
  spec: SvgCraftIconSpec,
  variant: SvgIconVariant = "outline",
  uid = "1",
): { variant: SvgIconVariant; markup: string; mass?: Array<[number, number, number]>; derived: boolean } {
  const { variant: picked, art, derived } = deriveVariantArt(spec, variant);
  const safeId = sanitizeUidToken(spec.id) || "icon";
  const safeUid = sanitizeUidToken(uid) || "1";
  const idPrefix = `oc-${safeId}-${picked}-${safeUid}`;

  if (art.rawMarkup) {
    return {
      variant: picked,
      markup: sanitizeSvgFragment(art.rawMarkup.replaceAll("__ID_PREFIX__", idPrefix)),
      mass: art.mass,
      derived,
    };
  }
  return {
    variant: picked,
    markup: renderRigLayersMarkup(art.layers ?? []),
    mass: art.mass,
    derived,
  };
}

/**
 * Compiles a complete SVG string, 60 Hz Web Animations keyframes per layer,
 * spatial stereo curve, Web Audio foley buffers, and an interactive preview HTML document.
 */
export function buildSvgIconArtifact(
  spec: SvgCraftIconSpec,
  options: { variant?: SvgIconVariant; size?: number; title?: string; className?: string; uid?: string } = {},
): SvgCraftBuildResult {
  const size = clamp(Number.isFinite(options.size) ? Number(options.size) : 24, 12, 512);
  const requestedVariant = options.variant ?? "outline";
  const safeUid = sanitizeUidToken(options.uid ?? "1") || "1";
  const { variant, markup, mass, derived } = resolveVariantMarkup(spec, requestedVariant, safeUid);
  const validation = validateMotionSpec(spec.motion);
  const durationMs = safeMotionDurationMs(spec.motion);
  const family = variantMotionFamily(variant);
  const requestedRigLayers = family === "solid" && spec.motion.solid ? spec.motion.solid : spec.motion.outline;
  const rigLayers = Array.isArray(requestedRigLayers) ? requestedRigLayers.slice(0, MAX_ICON_RIG_LAYERS) : [];
  const baked = bakeSpringRigMotion(rigLayers, durationMs);
  const springResidue = computeMotionResidue(baked);

  const keyframesByLayer: Record<number, SvgCraftKeyframe[]> = {};
  baked.forEach((ch, idx) => {
    const frames = keyframesOfSpringLayer(ch);
    if (frames.length > 0) keyframesByLayer[idx] = frames;
  });

  const spatialPath = computeSpatialSoundPath(spec.motion, variant, mass);
  const spatialTrajectory = computeSpatialStereoCurve(spatialPath);
  const stereoBuffer = renderStereoFoleySamples(spec, variant, FOLEY_SAMPLE_RATE);
  const soundCues = safeFoleyStrikes(spec.motion.sound).map((s) => ({
    ...s,
    stereoWidth: FOLEY_STEREO_WIDTHS[s.m] ?? 0.2,
  }));

  const ariaAttrs = options.title
    ? ` role="img" aria-label="${escapeAttr(options.title)}"`
    : ' aria-hidden="true"';
  const clsAttr = options.className ? ` class="${escapeAttr(options.className)}"` : "";
  const strokeAttrs =
    variant === "outline" || variant === "duotone"
      ? ' fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"'
      : ' fill="currentColor"';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"${strokeAttrs} data-craft-icon="${escapeAttr(spec.id)}" data-variant="${variant}"${ariaAttrs}${clsAttr}>${markup}</svg>`;

  // Quantize synthesized stereo audio cleanly to Int16 base64 for zero-asset interactive browser preview
  const pcm16 = new Int16Array(stereoBuffer.frameCount * 2);
  for (let i = 0; i < stereoBuffer.frameCount; i++) {
    pcm16[i * 2] = Math.round(clamp(stereoBuffer.left[i] ?? 0, -1, 1) * 32767);
    pcm16[i * 2 + 1] = Math.round(clamp(stereoBuffer.right[i] ?? 0, -1, 1) * 32767);
  }
  const pcmBase64 = Buffer.from(pcm16.buffer).toString("base64");

  const safeDataJson = JSON.stringify({
    durationMs,
    keyframesByLayer,
    soundCues,
    spatialTrajectory,
    sampleRate: stereoBuffer.sampleRate,
    frameCount: stereoBuffer.frameCount,
    pcmBase64,
  }).replaceAll("<", "\\u003c");

  const previewHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeAttr(spec.name)} (${variant})</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:#0b0f17; color:#e5e7eb; font:14px/1.5 system-ui,sans-serif; }
  button.card { display:flex; align-items:center; gap:12px; padding:16px 22px; border-radius:14px; border:1px solid #263043; background:#111827; color:#f8fafc; cursor:pointer; }
  button.card:hover { border-color:#6366f1; }
  button.card:focus-visible { outline:2px solid #818cf8; outline-offset:3px; }
</style>
</head>
<body>
<button class="card" type="button" id="trigger" aria-label="${escapeAttr(spec.name)}">
  ${svg}
  <span>${escapeAttr(spec.name)} · ${variant}</span>
</button>
<script>
(() => {
  const spec = ${safeDataJson};
  const btn = document.getElementById('trigger');
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let audioState = null;
  let decodedBuffer = null;
  let lastTap = -Infinity;
  function ensureAudio() {
    if (audioState !== null) return audioState;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return (audioState = undefined);
    const audio = new Ctor({ latencyHint: 'interactive' });
    let out = audio.destination;
    if (audio.createDynamicsCompressor) {
      out = audio.createDynamicsCompressor();
      out.threshold.value = -14;
      out.knee.value = 8;
      out.ratio.value = 4;
      out.attack.value = 0.002;
      out.release.value = 0.16;
      out.connect(audio.destination);
    }
    return (audioState = { audio, out });
  }
  function gainForInterval(sec) {
    const t = Math.max(0, Math.min(1, (sec - 0.075) / 0.48));
    return 0.42 + 0.58 * t * t * (3 - 2 * t);
  }
  function playAudio() {
    if (!spec.frameCount || !spec.pcmBase64) return;
    const live = ensureAudio();
    if (!live) return;
    const { audio, out } = live;
    const startPlay = () => {
      if (audio.state !== 'running') return;
      if (!decodedBuffer) {
        const bin = atob(spec.pcmBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const pcm = new Int16Array(bytes.buffer);
        const left = new Float32Array(spec.frameCount);
        const right = new Float32Array(spec.frameCount);
        for (let i = 0; i < spec.frameCount; i++) {
          left[i] = pcm[i * 2] / 32767;
          right[i] = pcm[i * 2 + 1] / 32767;
        }
        decodedBuffer = audio.createBuffer(2, spec.frameCount, spec.sampleRate);
        decodedBuffer.copyToChannel(left, 0);
        decodedBuffer.copyToChannel(right, 1);
      }
      const now = audio.currentTime;
      const level = gainForInterval(now - lastTap);
      lastTap = now;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(level, now);
      const src = audio.createBufferSource();
      src.buffer = decodedBuffer;
      src.connect(gain).connect(out);
      src.start(now);
    };
    if (audio.state === 'running') startPlay();
    else audio.resume().then(startPlay).catch(() => {});
  }
  function triggerMotion(withSound) {
    if (withSound) playAudio();
    if (reduce()) return;
    for (const el of btn.querySelectorAll('[data-rig-layer]')) {
      const idx = el.getAttribute('data-rig-layer');
      const frames = spec.keyframesByLayer[idx];
      if (frames && el.animate) el.animate(frames, { duration: spec.durationMs });
    }
  }
  btn.addEventListener('pointerenter', () => triggerMotion(false));
  btn.addEventListener('click', () => triggerMotion(true));
  btn.addEventListener('focusin', (e) => { if (btn.matches && btn.matches(':focus-visible')) triggerMotion(false); });
})();
</script>
</body>
</html>`;

  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    variant,
    derivedVariant: derived,
    uid: safeUid,
    size,
    durationMs,
    springResidue,
    markup,
    svg,
    keyframesByLayer,
    spatialTrajectory,
    soundCues,
    audioSynthesis: {
      sampleRate: stereoBuffer.sampleRate,
      durationMs: stereoBuffer.durationMs,
      frameCount: stereoBuffer.frameCount,
      stereoWidth: stereoBuffer.stereoWidth,
      peakPan: stereoBuffer.peakPan,
    },
    validation,
    previewHtml,
  };
}

/**
 * Builds all 5 visual styles (`outline`, `solid`, `duotone`, `glass`, `tonal`) for one icon.
 */
export function buildAllIconVariants(
  spec: SvgCraftIconSpec,
  options: { size?: number; title?: string; uid?: string } = {},
): Record<SvgIconVariant, SvgCraftBuildResult> {
  return {
    outline: buildSvgIconArtifact(spec, { ...options, variant: "outline" }),
    solid: buildSvgIconArtifact(spec, { ...options, variant: "solid" }),
    duotone: buildSvgIconArtifact(spec, { ...options, variant: "duotone" }),
    glass: buildSvgIconArtifact(spec, { ...options, variant: "glass" }),
    tonal: buildSvgIconArtifact(spec, { ...options, variant: "tonal" }),
  };
}

/**
 * Emits a static SVG sprite sheet (`<svg style="display:none"><symbol id="...">`) for emails/SSR/zero-JS.
 */
export function toStaticSvgSprite(
  specs: SvgCraftIconSpec[],
  variant: SvgIconVariant = "outline",
): { spriteSvg: string; usageExample: string } {
  const symbols = specs.map((spec, idx) => {
    const built = buildSvgIconArtifact(spec, { variant, uid: `sp${idx}` });
    const strokeAttrs =
      variant === "outline" || variant === "duotone"
        ? ' fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"'
        : ' fill="currentColor"';
    return `<symbol id="${escapeAttr(spec.id)}" viewBox="0 0 24 24"${strokeAttrs}>${built.markup}</symbol>`;
  });
  return {
    spriteSvg: `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${symbols.join("")}</svg>`,
    usageExample: `<svg width="24" height="24" aria-hidden="true"><use href="#${escapeAttr(specs[0]?.id ?? "icon")}" /></svg>`,
  };
}

/**
 * Emits a zero-dependency Light-DOM `<oc-icon>` Custom Element wrapper honoring
 * ancestor interactive controls, `:focus-visible`, and `prefers-reduced-motion`.
 */
export function toWebComponentRuntimeCode(spec: SvgCraftIconSpec): string {
  const all = buildAllIconVariants(spec, { uid: "wc" });
  const variantsMap = Object.fromEntries(
    SVG_ICON_VARIANTS.map((v) => [
      v,
      { markup: all[v].markup, keyframesByLayer: all[v].keyframesByLayer },
    ]),
  );
  const iconDataJson = JSON.stringify({
    id: typeof spec.id === "string" ? spec.id : "icon",
    ms: safeMotionDurationMs(spec.motion),
    variants: variantsMap,
  }).replaceAll("<", "\\u003c");
  return `// Light-DOM Web Component (inherits CSS currentColor cleanly)
const ICON_DATA = ${iconDataJson};

export function triggerTarget(el) {
  return el?.parentElement?.closest?.('button, a, label, summary, [role="button"], [role="menuitem"], [role="tab"], [data-icon-trigger]') ?? el;
}

export class Oc${safeComponentIdentifier(spec.id)}Element extends HTMLElement {
  static observedAttributes = ['variant', 'size', 'animate', 'label'];
  #unbind = null;
  connectedCallback() { this.render(); }
  disconnectedCallback() { this.#unbind?.(); this.#unbind = null; }
  attributeChangedCallback() { if (this.isConnected) this.render(); }
  play() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const variant = this.getAttribute('variant') || 'outline';
    const variants = ICON_DATA.variants;
    const v = Object.prototype.hasOwnProperty.call(variants, variant) ? variants[variant] : variants.outline;
    for (const el of this.querySelectorAll('[data-rig-layer]')) {
      const frames = v.keyframesByLayer[el.getAttribute('data-rig-layer')];
      if (frames && el.animate) el.animate(frames, { duration: ICON_DATA.ms });
    }
  }
  render() {
    this.#unbind?.();
    const variant = this.getAttribute('variant') || 'outline';
    const requestedSize = Number(this.getAttribute('size') || 24);
    const size = Number.isFinite(requestedSize) ? Math.max(12, Math.min(512, requestedSize)) : 24;
    const label = this.getAttribute('label');
    const variants = ICON_DATA.variants;
    const v = Object.prototype.hasOwnProperty.call(variants, variant) ? variants[variant] : variants.outline;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    const stroked = variant === 'outline' || variant === 'duotone';
    svg.setAttribute('fill', stroked ? 'none' : 'currentColor');
    if (stroked) {
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.5');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
    }
    if (label) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', label);
    } else {
      svg.setAttribute('aria-hidden', 'true');
    }
    svg.innerHTML = v.markup;
    this.replaceChildren(svg);
    const animate = this.getAttribute('animate') || 'hover';
    if (animate === 'none') return;
    if (animate === 'mount') { requestAnimationFrame(() => this.play()); return; }
    const target = triggerTarget(this);
    const events = animate === 'click' ? ['click'] : ['pointerenter', 'focusin'];
    const handler = (ev) => {
      if (ev.type === 'focusin' && !target.matches?.(':focus-visible')) return;
      this.play();
    };
    for (const ev of events) target.addEventListener(ev, handler);
    this.#unbind = () => { for (const ev of events) target.removeEventListener(ev, handler); };
  }
}
`;
}

/**
 * Emits a TypeScript `React.forwardRef` component supporting all 5 visual styles and `ref.current.play()`.
 */
export function toReactComponentCode(spec: SvgCraftIconSpec): string {
  const componentName = safeComponentIdentifier(spec.id);
  const durationMs = safeMotionDurationMs(spec.motion);
  const all = buildAllIconVariants(spec, { uid: "rx" });
  const variantsJson = JSON.stringify(
    Object.fromEntries(SVG_ICON_VARIANTS.map((v) => [v, { markup: all[v].markup, keyframes: all[v].keyframesByLayer }])),
  ).replaceAll("<", "\\u003c");
  return `import * as React from "react";

export type ${componentName}Variant = "outline" | "solid" | "duotone" | "glass" | "tonal";

export interface ${componentName}Props {
  variant?: ${componentName}Variant;
  size?: number;
  animate?: "hover" | "click" | "mount" | "none";
  title?: string;
  className?: string;
}

export interface ${componentName}Handle {
  play: () => void;
  stop: () => void;
}

const DATA = ${variantsJson};

export const ${componentName} = React.forwardRef<${componentName}Handle, ${componentName}Props>(
  ({ variant = "outline", size = 24, animate = "hover", title, className }, ref) => {
    const svgRef = React.useRef<SVGSVGElement | null>(null);
    const active = React.useRef<Animation[]>([]);
    const stop = React.useCallback(() => {
      for (const anim of active.current) anim.cancel();
      active.current = [];
    }, []);
    const play = React.useCallback(() => {
      stop();
      if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const root = svgRef.current;
      if (!root) return;
      const entry = DATA[variant] ?? DATA.outline;
      for (const el of root.querySelectorAll("[data-rig-layer]")) {
        const frames = entry.keyframes[el.getAttribute("data-rig-layer") ?? ""];
        if (frames && typeof el.animate === "function") {
          active.current.push(el.animate(frames, { duration: ${durationMs} }));
        }
      }
    }, [stop, variant]);

    React.useImperativeHandle(ref, () => ({ play, stop }), [play, stop]);

    React.useEffect(() => {
      if (animate === "mount") {
        const id = requestAnimationFrame(play);
        return () => cancelAnimationFrame(id);
      }
      if (animate === "none") return;
      const svg = svgRef.current;
      const trigger = svg?.parentElement?.closest?.('button, a, label, [role="button"], [data-icon-trigger]') ?? svg;
      if (!trigger) return;
      const evs = animate === "click" ? ["click"] : ["pointerenter", "focusin"];
      const onEv = (e: Event) => {
        if (e.type === "focusin" && !(trigger as Element).matches?.(":focus-visible")) return;
        play();
      };
      for (const ev of evs) trigger.addEventListener(ev, onEv);
      return () => {
        for (const ev of evs) trigger.removeEventListener(ev, onEv);
      };
    }, [animate, play]);

    const entry = DATA[variant] ?? DATA.outline;
    const isStroked = variant === "outline" || variant === "duotone";
    return (
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={isStroked ? "none" : "currentColor"}
        stroke={isStroked ? "currentColor" : undefined}
        strokeWidth={isStroked ? 1.5 : undefined}
        strokeLinecap={isStroked ? "round" : undefined}
        strokeLinejoin={isStroked ? "round" : undefined}
        className={className}
        role={title ? "img" : undefined}
        aria-label={title || undefined}
        aria-hidden={title ? undefined : true}
        dangerouslySetInnerHTML={{ __html: entry.markup }}
      />
    );
  },
);
${componentName}.displayName = "${componentName}";
`;
}

/**
 * Generates Figma multi-variant component structure (`Style=Outline|Solid|Duotone|Glass|Tonal`)
 * mapped cleanly to one primary `Selection colors` swatch (`currentColor`).
 */
export function toFigmaDesignSpec(spec: SvgCraftIconSpec): {
  componentName: string;
  frameSize: 24;
  selectionColorCount: 1;
  properties: { Style: SvgIconVariant[] };
  variants: Record<SvgIconVariant, { svg: string; notes: string }>;
} {
  const all = buildAllIconVariants(spec, { size: 24, uid: "fig" });
  return {
    componentName: spec.name,
    frameSize: 24,
    selectionColorCount: 1,
    properties: { Style: [...SVG_ICON_VARIANTS] },
    variants: {
      outline: { svg: all.outline.svg, notes: "1.5px stroke, round cap/join, primary Selection color" },
      solid: { svg: all.solid.svg, notes: "Even-odd solid silhouette cutouts, primary Selection color" },
      duotone: { svg: all.duotone.svg, notes: "20% tint backing plate + 1.5px outline stroke, single color swatch" },
      glass: { svg: all.glass.svg, notes: "Mask-clipped feGaussianBlur frosted pane + top specular rim" },
      tonal: { svg: all.tonal.svg, notes: "Stroke-free 35% secondary + 100% foreground mass layers" },
    },
  };
}

/**
 * Compact 1-line token-saving search across built-in presets (mirrors MCP token efficiency pattern).
 */
export function searchSvgCraftPresets(query: string, category?: string): {
  matches: number;
  lines: string[];
  presets: Array<{ id: string; name: string; category: string; variants: SvgIconVariant[] }>;
} {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtered = SVG_ICON_CRAFT_PRESETS.filter((p) => {
    if (category && p.category.toLowerCase() !== category.trim().toLowerCase()) return false;
    if (terms.length === 0) return true;
    const hay = `${p.id} ${p.name} ${p.category} ${p.description ?? ""}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
  return {
    matches: filtered.length,
    lines: filtered.map((p) => `${p.id} — ${p.name} (${p.category}) · 5 variants · spring+foley`),
    presets: filtered.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      variants: [...SVG_ICON_VARIANTS],
    })),
  };
}

// ---------------------------------------------------------------------------
// Five Original Clean-Room MIT Presets (All 5 Styles Natively Authored)
// ---------------------------------------------------------------------------

export const SVG_ICON_CRAFT_PRESETS: SvgCraftIconSpec[] = [
  {
    id: "pulse-bell",
    name: "Pulse Bell",
    category: "Communication",
    description: "Swinging bell crown with trailing clapper following parent rotation on a secondary spring.",
    svg: {
      outline: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 3.2],
            inner:
              '<path d="M10.5 4.25A1.5 1.5 0 0 1 13.5 4.25V5M6.25 11.25a5.75 5.75 0 0 1 11.5 0c0 3.25 1.25 4.85 2 5.75H4.25c.75-.9 2-2.5 2-5.75Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 17],
            inner: '<path d="M9.6 18.2a2.5 2.5 0 0 0 4.8 0"/>',
          },
        ],
        mass: [
          [12, 11.5, 190],
          [12, 19.2, 38],
        ],
      },
      solid: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 3.2],
            inner:
              '<path fill-rule="evenodd" d="M12 2.5A2.25 2.25 0 0 0 9.75 4.75v.42A6.5 6.5 0 0 0 5.5 11.25c0 2.9-.95 4.35-1.85 5.4A.75.75 0 0 0 4.25 17.75h15.5a.75.75 0 0 0 .6-1.1c-.9-1.05-1.85-2.5-1.85-5.4a6.5 6.5 0 0 0-4.25-6.08v-.42A2.25 2.25 0 0 0 12 2.5Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 17],
            inner: '<path d="M9.15 18.75a3 3 0 0 0 5.7 0H9.15Z"/>',
          },
        ],
        mass: [
          [12, 11.5, 210],
          [12, 19.5, 42],
        ],
      },
      duotone: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 3.2],
            inner:
              '<path fill="currentColor" fill-opacity="0.2" stroke="none" d="M6.25 11.25a5.75 5.75 0 0 1 11.5 0c0 3.25 1.25 4.85 2 5.75H4.25c.75-.9 2-2.5 2-5.75Z"/><path d="M10.5 4.25A1.5 1.5 0 0 1 13.5 4.25V5M6.25 11.25a5.75 5.75 0 0 1 11.5 0c0 3.25 1.25 4.85 2 5.75H4.25c.75-.9 2-2.5 2-5.75Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 17],
            inner: '<path d="M9.6 18.2a2.5 2.5 0 0 0 4.8 0"/>',
          },
        ],
        mass: [
          [12, 11.5, 190],
          [12, 19.2, 38],
        ],
      },
      glass: {
        rawMarkup:
          '<defs><mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 13.33%"><path fill="#fff" d="M6 11.25a6 6 0 0 1 12 0c0 3.1 1.15 4.65 1.9 5.6H4.1c.75-.95 1.9-2.5 1.9-5.6Z"/></g></mask><linearGradient id="__ID_PREFIX__-g0" x1="12" y1="3" x2="12" y2="18" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.48"/><stop offset="1" stop-color="currentColor" stop-opacity="0.22"/></linearGradient><linearGradient id="__ID_PREFIX__-rim" x1="12" y1="4" x2="12" y2="13" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 13.33%"><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 70.83%"><path fill="currentColor" fill-opacity="0.72" d="M9.15 18.75a3 3 0 0 0 5.7 0H9.15Z"/></g></g><g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)"><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 13.33%"><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 70.83%"><path fill="currentColor" d="M9.15 18.75a3 3 0 0 0 5.7 0H9.15Z"/></g></g></g></g><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 13.33%"><path fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9" d="M6 11.25a6 6 0 0 1 12 0c0 3.1 1.15 4.65 1.9 5.6H4.1c.75-.95 1.9-2.5 1.9-5.6Z"/></g>',
        mass: [
          [12, 11.5, 200],
          [12, 19.3, 40],
        ],
      },
      tonal: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 3.2],
            inner:
              '<path fill="currentColor" d="M5.75 11.25a6.25 6.25 0 0 1 12.5 0c0 3 1.05 4.45 1.85 5.5H3.9c.8-1.05 1.85-2.5 1.85-5.5Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 17],
            inner: '<path fill="currentColor" fill-opacity="0.35" d="M9.2 18.2a2.9 2.9 0 0 0 5.6 0H9.2Z"/>',
          },
        ],
        mass: [
          [12, 11.5, 205],
          [12, 19.3, 38],
        ],
      },
    },
    motion: {
      ms: 1100,
      dir: [-1, 0],
      sound: [
        { m: "brass", t: 0.105, v: 1 },
        { m: "brass", t: 0.36, v: 0.38, p: 1.003 },
      ],
      outline: [
        {
          parent: -1,
          ox: 12,
          oy: 3.2,
          channels: {
            r: {
              push: [
                [-20, 0, 0.13],
                [8, 0.17, 0.31],
              ],
              spring: [3.6, 0.26],
            },
          },
        },
        {
          parent: 0,
          ox: 12,
          oy: 17,
          channels: {
            r: {
              follow: [0, "r"],
              spring: [3.2, 0.32],
              relative: true,
            },
          },
        },
      ],
    },
  },
  {
    id: "craft-spark",
    name: "Craft Spark",
    category: "Art & design",
    description: "Four-point craft star executing an exact 90-degree symmetry turn while orbiting a twin satellite glint.",
    svg: {
      outline: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [11, 12],
            inner: '<path d="M11 4.5l1.95 5.55L18.5 12l-5.55 1.95L11 19.5l-1.95-5.55L3.5 12l5.55-1.95L11 4.5Z"/>',
          },
          {
            layer: 1,
            parent: -1,
            origin: [18.5, 5.5],
            inner: '<path d="M18.5 3.5v4M16.5 5.5h4"/>',
          },
        ],
      },
      solid: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [11, 12],
            inner: '<path d="M11 4.2l2.1 5.7 5.7 2.1-5.7 2.1L11 19.8l-2.1-5.7L3.2 12l5.7-2.1L11 4.2Z"/>',
          },
          {
            layer: 1,
            parent: -1,
            origin: [18.5, 5.5],
            inner: '<circle cx="18.5" cy="5.5" r="2"/>',
          },
        ],
      },
      duotone: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [11, 12],
            inner:
              '<path fill="currentColor" fill-opacity="0.2" stroke="none" d="M11 4.5l1.95 5.55L18.5 12l-5.55 1.95L11 19.5l-1.95-5.55L3.5 12l5.55-1.95L11 4.5Z"/><path d="M11 4.5l1.95 5.55L18.5 12l-5.55 1.95L11 19.5l-1.95-5.55L3.5 12l5.55-1.95L11 4.5Z"/>',
          },
          {
            layer: 1,
            parent: -1,
            origin: [18.5, 5.5],
            inner: '<path d="M18.5 3.5v4M16.5 5.5h4"/>',
          },
        ],
      },
      glass: {
        rawMarkup:
          '<defs><mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:45.83% 50.00%"><path fill="#fff" d="M11 4.2l2.1 5.7 5.7 2.1-5.7 2.1L11 19.8l-2.1-5.7L3.2 12l5.7-2.1L11 4.2Z"/></g></mask><linearGradient id="__ID_PREFIX__-g0" x1="11" y1="4" x2="11" y2="20" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.48"/><stop offset="1" stop-color="currentColor" stop-opacity="0.22"/></linearGradient><linearGradient id="__ID_PREFIX__-rim" x1="11" y1="4" x2="11" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.88"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g data-rig-layer="1" style="transform-box:view-box;transform-origin:77.08% 22.92%"><circle cx="18.5" cy="5.5" r="2.1" fill="currentColor" fill-opacity="0.72"/></g><g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)"><g data-rig-layer="1" style="transform-box:view-box;transform-origin:77.08% 22.92%"><circle cx="18.5" cy="5.5" r="2.4" fill="currentColor"/></g></g></g><g data-rig-layer="0" style="transform-box:view-box;transform-origin:45.83% 50.00%"><path fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9" d="M11 4.2l2.1 5.7 5.7 2.1-5.7 2.1L11 19.8l-2.1-5.7L3.2 12l5.7-2.1L11 4.2Z"/></g>',
      },
      tonal: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [11, 12],
            inner: '<path fill="currentColor" d="M11 4.2l2.1 5.7 5.7 2.1-5.7 2.1L11 19.8l-2.1-5.7L3.2 12l5.7-2.1L11 4.2Z"/>',
          },
          {
            layer: 1,
            parent: -1,
            origin: [18.5, 5.5],
            inner: '<circle fill="currentColor" fill-opacity="0.35" cx="18.5" cy="5.5" r="2.2"/>',
          },
        ],
      },
    },
    motion: {
      ms: 850,
      dir: [0, -1],
      sound: [{ m: "glass", t: 0.08, v: 0.9 }],
      outline: [
        {
          parent: -1,
          ox: 11,
          oy: 12,
          channels: {
            r: { turn: [[90, 0, 0.42]], spring: [4.2, 0.42] },
            s: { push: [[0.14, 0, 0.24]], spring: [5.0, 0.45] },
          },
        },
        {
          parent: -1,
          ox: 18.5,
          oy: 5.5,
          channels: {
            s: { push: [[0.28, 0.08, 0.34]], spring: [4.8, 0.38] },
          },
        },
      ],
    },
  },
  {
    id: "shield-latch",
    name: "Shield Latch",
    category: "Security",
    description: "Protective crest that squashes vertically as its inner latch settles into lock.",
    svg: {
      outline: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12],
            inner: '<path d="M12 3.25 4.75 6.4v5.2c0 4.65 3.1 8.45 7.25 9.65 4.15-1.2 7.25-5 7.25-9.65V6.4L12 3.25Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 12],
            inner: '<path d="M9.25 12.2 11.15 14.1 15 10.15"/>',
          },
        ],
      },
      solid: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12],
            inner:
              '<path fill-rule="evenodd" d="M12 2.75 4.25 6.1v5.5c0 5.05 3.35 9.1 7.75 10.35 4.4-1.25 7.75-5.3 7.75-10.35V6.1L12 2.75Zm3.55 7.25a.75.75 0 0 1 0 1.06l-4.2 4.2a.75.75 0 0 1-1.06 0l-2.1-2.1a.75.75 0 1 1 1.06-1.06l1.57 1.57 3.67-3.67a.75.75 0 0 1 1.06 0Z"/>',
          },
        ],
      },
      duotone: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12],
            inner:
              '<path fill="currentColor" fill-opacity="0.2" stroke="none" d="M12 3.25 4.75 6.4v5.2c0 4.65 3.1 8.45 7.25 9.65 4.15-1.2 7.25-5 7.25-9.65V6.4L12 3.25Z"/><path d="M12 3.25 4.75 6.4v5.2c0 4.65 3.1 8.45 7.25 9.65 4.15-1.2 7.25-5 7.25-9.65V6.4L12 3.25Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 12],
            inner: '<path d="M9.25 12.2 11.15 14.1 15 10.15"/>',
          },
        ],
      },
      glass: {
        rawMarkup:
          '<defs><mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 50.00%"><path fill="#fff" d="M12 2.9 4.5 6.2v5.4c0 4.9 3.25 8.85 7.5 10.1 4.25-1.25 7.5-5.2 7.5-10.1V6.2L12 2.9Z"/></g></mask><linearGradient id="__ID_PREFIX__-g0" x1="12" y1="3" x2="12" y2="21.5" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.46"/><stop offset="1" stop-color="currentColor" stop-opacity="0.2"/></linearGradient><linearGradient id="__ID_PREFIX__-rim" x1="12" y1="3" x2="12" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.88"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)"><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 50.00%"><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 50.00%"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9.25 12.2 11.15 14.1 15 10.15"/></g></g></g></g><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 50.00%"><path fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9" d="M12 2.9 4.5 6.2v5.4c0 4.9 3.25 8.85 7.5 10.1 4.25-1.25 7.5-5.2 7.5-10.1V6.2L12 2.9Z"/><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 50.00%"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M9.25 12.2 11.15 14.1 15 10.15"/></g></g>',
      },
      tonal: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12],
            inner: '<path fill="currentColor" fill-opacity="0.35" d="M12 2.85 4.4 6.15v5.45c0 4.95 3.3 8.95 7.6 10.2 4.3-1.25 7.6-5.25 7.6-10.2V6.15L12 2.85Z"/>',
          },
          {
            layer: 1,
            parent: 0,
            origin: [12, 12],
            inner: '<path fill="currentColor" d="M15.4 9.75a.85.85 0 0 1 0 1.2l-3.95 3.95a.85.85 0 0 1-1.2 0l-2-2a.85.85 0 1 1 1.2-1.2l1.4 1.4 3.35-3.35a.85.85 0 0 1 1.2 0Z"/>',
          },
        ],
      },
    },
    motion: {
      ms: 780,
      dir: [0, 1],
      sound: [{ m: "metal", t: 0.06, v: 0.85 }],
      outline: [
        {
          parent: -1,
          ox: 12,
          oy: 12,
          channels: {
            sq: { push: [[0.11, 0, 0.16], [-0.07, 0.16, 0.34]], spring: [5.2, 0.36] },
          },
        },
        {
          parent: 0,
          ox: 12,
          oy: 12,
          channels: {
            s: { push: [[0.14, 0.05, 0.25]], spring: [4.8, 0.42] },
          },
        },
      ],
    },
  },
  {
    id: "layer-stack",
    name: "Layer Stack",
    category: "Art & design",
    description: "Design system layers parting cleanly along Z/Y axis using a smooth plateau hold before snapping shut.",
    svg: {
      outline: {
        layers: [
          { layer: 0, parent: -1, origin: [12, 8], inner: '<path d="M12 4 4.25 8 12 12l7.75-4L12 4Z"/>' },
          { layer: 1, parent: -1, origin: [12, 12.5], inner: '<path d="M4.25 12.25 12 16.25l7.75-4"/>' },
          { layer: 2, parent: -1, origin: [12, 16.5], inner: '<path d="M4.25 16.25 12 20.25l7.75-4"/>' },
        ],
      },
      solid: {
        layers: [
          { layer: 0, parent: -1, origin: [12, 8], inner: '<path d="M12 3.75 3.75 8 12 12.25 20.25 8 12 3.75Z"/>' },
          { layer: 1, parent: -1, origin: [12, 12.5], inner: '<path fill-rule="evenodd" d="M3.75 12.25 12 16.5l8.25-4.25-1.6-.82L12 14.85 5.35 11.43l-1.6.82Z"/>' },
          { layer: 2, parent: -1, origin: [12, 16.5], inner: '<path fill-rule="evenodd" d="M3.75 16.25 12 20.5l8.25-4.25-1.6-.82L12 18.85 5.35 15.43l-1.6.82Z"/>' },
        ],
      },
      duotone: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 8],
            inner: '<path fill="currentColor" fill-opacity="0.2" stroke="none" d="M12 4 4.25 8 12 12l7.75-4L12 4Z"/><path d="M12 4 4.25 8 12 12l7.75-4L12 4Z"/>',
          },
          { layer: 1, parent: -1, origin: [12, 12.5], inner: '<path d="M4.25 12.25 12 16.25l7.75-4"/>' },
          { layer: 2, parent: -1, origin: [12, 16.5], inner: '<path d="M4.25 16.25 12 20.25l7.75-4"/>' },
        ],
      },
      glass: {
        rawMarkup:
          '<defs><mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 33.33%"><path fill="#fff" d="M12 3.75 3.75 8 12 12.25 20.25 8 12 3.75Z"/></g></mask><linearGradient id="__ID_PREFIX__-g0" x1="12" y1="3.5" x2="12" y2="12.5" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.5"/><stop offset="1" stop-color="currentColor" stop-opacity="0.22"/></linearGradient><linearGradient id="__ID_PREFIX__-rim" x1="12" y1="3.5" x2="12" y2="10" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 52.08%"><path fill="currentColor" fill-opacity="0.65" d="M3.75 12.25 12 16.5l8.25-4.25-1.6-.82L12 14.85 5.35 11.43l-1.6.82Z"/></g><g data-rig-layer="2" style="transform-box:view-box;transform-origin:50.00% 68.75%"><path fill="currentColor" fill-opacity="0.45" d="M3.75 16.25 12 20.5l8.25-4.25-1.6-.82L12 18.85 5.35 15.43l-1.6.82Z"/></g><g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)"><g data-rig-layer="1" style="transform-box:view-box;transform-origin:50.00% 52.08%"><path fill="currentColor" d="M3.75 12.25 12 16.5l8.25-4.25-8.25-3.25-8.25 3.25Z"/></g></g></g><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 33.33%"><path fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9" d="M12 3.75 3.75 8 12 12.25 20.25 8 12 3.75Z"/></g>',
      },
      tonal: {
        layers: [
          { layer: 0, parent: -1, origin: [12, 8], inner: '<path fill="currentColor" d="M12 4 4.25 8 12 12l7.75-4L12 4Z"/>' },
          { layer: 1, parent: -1, origin: [12, 12.5], inner: '<path fill="currentColor" fill-opacity="0.35" d="M4.25 12.25 12 16.25l7.75-4-7.75-3.2-7.75 3.2Z"/>' },
          { layer: 2, parent: -1, origin: [12, 16.5], inner: '<path fill="currentColor" fill-opacity="0.35" d="M4.25 16.25 12 20.25l7.75-4-7.75-3.2-7.75 3.2Z"/>' },
        ],
      },
    },
    motion: {
      ms: 900,
      dir: [0, -1],
      sound: [
        { m: "paper", t: 0.05, v: 0.85 },
        { m: "paper", t: 0.38, v: 0.55, p: 0.94 },
      ],
      outline: [
        { parent: -1, ox: 12, oy: 8, channels: { y: { hold: [[-2.2, 0, 0.55, 0.14]], spring: [4.6, 0.42] } } },
        { parent: -1, ox: 12, oy: 12.5, channels: { y: { hold: [[-0.7, 0.04, 0.55, 0.14]], spring: [4.6, 0.44] } } },
        { parent: -1, ox: 12, oy: 16.5, channels: { y: { hold: [[1.1, 0.06, 0.55, 0.14]], spring: [4.6, 0.44] } } },
      ],
    },
  },
  {
    id: "vital-heart",
    name: "Vital Heart",
    category: "People & health",
    description: "Double-beat organic cardiac pulse bringing spatial volume forward along listener Z axis.",
    svg: {
      outline: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12.5],
            inner: '<path d="M12 19.6s-6.9-4.35-7.45-9.15A4.25 4.25 0 0 1 12 7.35a4.25 4.25 0 0 1 7.45 3.1C18.9 15.25 12 19.6 12 19.6Z"/>',
          },
        ],
      },
      solid: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12.5],
            inner: '<path d="M12 20.1c-.3 0-7.75-4.55-8.2-9.65A4.9 4.9 0 0 1 12 6.55a4.9 4.9 0 0 1 8.2 3.9c-.45 5.1-7.9 9.65-8.2 9.65Z"/>',
          },
        ],
      },
      duotone: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12.5],
            inner:
              '<path fill="currentColor" fill-opacity="0.2" stroke="none" d="M12 19.6s-6.9-4.35-7.45-9.15A4.25 4.25 0 0 1 12 7.35a4.25 4.25 0 0 1 7.45 3.1C18.9 15.25 12 19.6 12 19.6Z"/><path d="M12 19.6s-6.9-4.35-7.45-9.15A4.25 4.25 0 0 1 12 7.35a4.25 4.25 0 0 1 7.45 3.1C18.9 15.25 12 19.6 12 19.6Z"/>',
          },
        ],
      },
      glass: {
        rawMarkup:
          '<defs><mask id="__ID_PREFIX__-m0"><rect width="24" height="24" fill="#000"/><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 52.08%"><path fill="#fff" d="M12 20.1c-.3 0-7.75-4.55-8.2-9.65A4.9 4.9 0 0 1 12 6.55a4.9 4.9 0 0 1 8.2 3.9c-.45 5.1-7.9 9.65-8.2 9.65Z"/></g></mask><linearGradient id="__ID_PREFIX__-g0" x1="12" y1="4.5" x2="12" y2="20" gradientUnits="userSpaceOnUse"><stop stop-color="currentColor" stop-opacity="0.5"/><stop offset="1" stop-color="currentColor" stop-opacity="0.24"/></linearGradient><linearGradient id="__ID_PREFIX__-rim" x1="12" y1="4.5" x2="12" y2="14" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="__ID_PREFIX__-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6"/></filter></defs><g mask="url(#__ID_PREFIX__-m0)"><g filter="url(#__ID_PREFIX__-blur)"><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 52.08%"><circle cx="12" cy="11.5" r="3.4" fill="currentColor" fill-opacity="0.72"/></g></g></g><g data-rig-layer="0" style="transform-box:view-box;transform-origin:50.00% 52.08%"><path fill="url(#__ID_PREFIX__-g0)" stroke="url(#__ID_PREFIX__-rim)" stroke-width="0.9" d="M12 20.1c-.3 0-7.75-4.55-8.2-9.65A4.9 4.9 0 0 1 12 6.55a4.9 4.9 0 0 1 8.2 3.9c-.45 5.1-7.9 9.65-8.2 9.65Z"/></g>',
      },
      tonal: {
        layers: [
          {
            layer: 0,
            parent: -1,
            origin: [12, 12.5],
            inner:
              '<path fill="currentColor" fill-opacity="0.35" d="M12 20.1c-.3 0-7.75-4.55-8.2-9.65A4.9 4.9 0 0 1 12 6.55a4.9 4.9 0 0 1 8.2 3.9c-.45 5.1-7.9 9.65-8.2 9.65Z"/><path fill="currentColor" d="M12 16.75s-3.9-2.4-4.25-5.1A2.45 2.45 0 0 1 12 9.85a2.45 2.45 0 0 1 4.25 1.8c-.35 2.7-4.25 5.1-4.25 5.1Z"/>',
          },
        ],
      },
    },
    motion: {
      ms: 820,
      sound: [
        { m: "heartbeat", t: 0.04, v: 1 },
        { m: "heartbeat", t: 0.24, v: 0.72, p: 0.92 },
      ],
      outline: [
        {
          parent: -1,
          ox: 12,
          oy: 12.5,
          channels: {
            s: { push: [[0.2, 0, 0.14], [0.14, 0.2, 0.34]], spring: [5.4, 0.45] },
          },
        },
      ],
    },
  },
];

export function findSvgIconCraftPreset(idOrName: string): SvgCraftIconSpec | undefined {
  const key = idOrName.trim().toLowerCase();
  return SVG_ICON_CRAFT_PRESETS.find((p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key);
}
