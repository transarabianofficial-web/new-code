import type { ComputerAction } from "@opencrew/contracts";

const MAX_COORDINATE = 32_768;
const MAX_TEXT_LENGTH = 2_000;
const MAX_SCROLL_DELTA = 1_200;

const KEY_ALIASES: Record<string, string> = {
  ctrl: "Control",
  control: "Control",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  meta: "Meta",
  cmd: "Meta",
  command: "Meta",
  super: "Meta",
  enter: "Enter",
  return: "Enter",
  esc: "Escape",
  escape: "Escape",
  tab: "Tab",
  space: "Space",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  up: "ArrowUp",
  arrowup: "ArrowUp",
  down: "ArrowDown",
  arrowdown: "ArrowDown",
  left: "ArrowLeft",
  arrowleft: "ArrowLeft",
  right: "ArrowRight",
  arrowright: "ArrowRight",
};

/**
 * Parse and bound a model-proposed computer action. Unknown fields are ignored; invalid
 * coordinates, key chords, oversized text, and non-finite numbers are rejected.
 */
export function parseComputerAction(
  value: unknown,
  bounds?: { width: number; height: number },
): ComputerAction {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Computer action must be an object");
  }
  const raw = value as Record<string, unknown>;
  const type = String(raw.type ?? raw.action ?? "");
  if (type === "click" || type === "doubleClick" || type === "double_click" || type === "scroll") {
    const x = finiteCoordinate(raw.x, "x");
    const y = finiteCoordinate(raw.y, "y");
    if (bounds && (x >= bounds.width || y >= bounds.height)) {
      throw new Error("Computer action coordinates are outside the shared frame");
    }
    if (type === "scroll") {
      const deltaY = Number(raw.deltaY ?? raw.delta_y);
      if (!Number.isFinite(deltaY) || deltaY === 0) throw new Error("Scroll delta must be a non-zero finite number");
      return { type: "scroll", x, y, deltaY: Math.max(-MAX_SCROLL_DELTA, Math.min(MAX_SCROLL_DELTA, Math.round(deltaY))) };
    }
    return { type: type === "double_click" ? "doubleClick" : type, x, y };
  }
  if (type === "typeText" || type === "type_text") {
    const text = raw.text;
    if (typeof text !== "string" || text.length === 0 || text.length > MAX_TEXT_LENGTH) {
      throw new Error(`Text action must contain 1–${MAX_TEXT_LENGTH} characters`);
    }
    return { type: "typeText", text };
  }
  if (type === "pressKey" || type === "press_key") {
    if (typeof raw.key !== "string") throw new Error("Key action is missing a key");
    return { type: "pressKey", key: normalizeKeyChord(raw.key) };
  }
  throw new Error(`Unsupported computer action: ${type || "(missing type)"}`);
}

export function normalizeKeyChord(input: string): string {
  const parts = input.split("+").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 4) throw new Error("Key chord is empty or too long");
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const rawPart of parts) {
    const lower = rawPart.toLowerCase();
    let key = KEY_ALIASES[lower];
    if (!key && /^[a-z]$/i.test(rawPart)) key = rawPart.toUpperCase();
    if (!key && /^\d$/.test(rawPart)) key = rawPart;
    if (!key && /^f(?:[1-9]|1[0-2])$/i.test(rawPart)) key = rawPart.toUpperCase();
    if (!key) throw new Error(`Unsupported key: ${rawPart}`);
    if (seen.has(key)) throw new Error("Duplicate key in chord");
    seen.add(key);
    normalized.push(key);
  }
  const modifiers = new Set(["Control", "Alt", "Shift", "Meta"]);
  const nonModifiers = normalized.filter((part) => !modifiers.has(part));
  if (nonModifiers.length !== 1) throw new Error("A key chord must contain exactly one non-modifier key");
  return normalized.join("+");
}

function finiteCoordinate(value: unknown, label: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > MAX_COORDINATE) {
    throw new Error(`Computer action ${label} coordinate is invalid`);
  }
  return Math.round(number);
}
