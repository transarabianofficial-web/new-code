import { basename, extname } from "node:path";
import { inflateSync } from "node:zlib";
import type { Skill } from "@opencrew/contracts";
import { inferSkillCategory } from "./catalog";
import { compileSkillEngineering } from "./skill-compiler";
import { id, now, slugify } from "./util";

export type SkillExportFormat = "md" | "txt" | "pdf" | "json";

export function normalizeSkillFormat(filename: string, mime?: string): string {
  const ext = extname(filename).replace(/^\./, "").toLowerCase();
  if (ext === "markdown" || ext === "mdx") return "md";
  if (ext === "yml") return "yaml";
  if (ext === "text" || ext === "log") return "txt";
  if (ext) return ext;
  if (mime?.includes("pdf")) return "pdf";
  if (mime?.includes("markdown")) return "md";
  if (mime?.includes("json")) return "json";
  if (mime?.includes("yaml")) return "yaml";
  return "txt";
}

function unescapePdfLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    i++;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "\\" || next === "(" || next === ")") out += next;
    else if (next === "\r") {
      if (raw[i + 1] === "\n") i++;
    } else if (next === "\n") {
      // line continuation
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      if (raw[i + 1] && /[0-7]/.test(raw[i + 1]!)) oct += raw[++i];
      if (raw[i + 1] && /[0-7]/.test(raw[i + 1]!)) oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (!clean) return "";
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, "hex");
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let text = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      text += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!);
    }
    return text;
  }
  return bytes.toString("latin1");
}

function parsePdfContentStream(content: string): string {
  const lines: string[] = [];
  let currentLine = "";

  const flushLine = () => {
    const trimmed = currentLine.replace(/\s+/g, " ").trim();
    if (trimmed) lines.push(trimmed);
    currentLine = "";
  };

  let i = 0;
  const len = content.length;
  while (i < len) {
    const ch = content[i]!;
    if (ch === "(") {
      let depth = 1;
      let raw = "";
      i++;
      while (i < len && depth > 0) {
        const c = content[i]!;
        if (c === "\\") {
          raw += c + (content[i + 1] ?? "");
          i += 2;
          continue;
        }
        if (c === "(") depth++;
        else if (c === ")") {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
        raw += c;
        i++;
      }
      const decoded = unescapePdfLiteral(raw);
      if (decoded) {
        const rest = content.slice(i, i + 16);
        if (/^\s*['"]/.test(rest)) {
          flushLine();
        }
        currentLine += decoded;
      }
      continue;
    }

    if (ch === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i + 1);
      if (end > i) {
        const decoded = decodePdfHexString(content.slice(i + 1, end));
        if (decoded) currentLine += decoded;
        i = end + 1;
        continue;
      }
    }

    if (ch === "[") {
      // PDF TJ array
      i++;
      while (i < len && content[i] !== "]") {
        const c = content[i]!;
        if (c === "(") {
          let depth = 1;
          let raw = "";
          i++;
          while (i < len && depth > 0) {
            const inner = content[i]!;
            if (inner === "\\") {
              raw += inner + (content[i + 1] ?? "");
              i += 2;
              continue;
            }
            if (inner === "(") depth++;
            else if (inner === ")") {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
            raw += inner;
            i++;
          }
          currentLine += unescapePdfLiteral(raw);
          continue;
        }
        if (c === "<" && content[i + 1] !== "<") {
          const end = content.indexOf(">", i + 1);
          if (end > i) {
            currentLine += decodePdfHexString(content.slice(i + 1, end));
            i = end + 1;
            continue;
          }
        }
        if (c === "-" || /\d/.test(c)) {
          let num = "";
          while (i < len && /[-\d.]/.test(content[i]!)) num += content[i++];
          const val = Number(num);
          if (!Number.isNaN(val) && val < -120 && currentLine && !currentLine.endsWith(" ")) {
            currentLine += " ";
          }
          continue;
        }
        i++;
      }
      if (content[i] === "]") i++;
      continue;
    }

    if (/[A-Za-z*]/.test(ch)) {
      let tok = "";
      while (i < len && /[A-Za-z0-9*]/.test(content[i]!)) tok += content[i++];
      if (tok === "T*" || tok === "Td" || tok === "TD" || tok === "Tm" || tok === "ET") {
        flushLine();
      } else if (tok === "Tj" || tok === "TJ") {
        if (currentLine && !currentLine.endsWith(" ")) currentLine += " ";
      }
      continue;
    }

    i++;
  }
  flushLine();
  return lines.join("\n");
}

/**
 * Pure-Node PDF text extractor handling both plain and FlateDecode content streams.
 */
export function extractPdfText(buf: Buffer): string {
  const MAX_DECOMPRESSED_STREAM_BYTES = 4 * 1024 * 1024;
  const MAX_TOTAL_TEXT_CHARS = 2 * 1024 * 1024;
  const MAX_PDF_STREAMS = 500;
  const raw = buf.toString("latin1");
  const extractedSections: string[] = [];
  let totalChars = 0;
  let streamCount = 0;

  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null && streamCount < MAX_PDF_STREAMS && totalChars < MAX_TOTAL_TEXT_CHARS) {
    streamCount += 1;
    const dict = match[1] ?? "";
    const streamStr = match[2] ?? "";
    const streamBuf = Buffer.from(streamStr, "latin1");
    let decoded = "";
    if (/\/FlateDecode/.test(dict)) {
      try {
        decoded = inflateSync(streamBuf, { maxOutputLength: MAX_DECOMPRESSED_STREAM_BYTES }).toString("latin1");
      } catch {
        try {
          decoded = inflateSync(streamBuf.subarray(0, Math.max(0, streamBuf.length - 1)), {
            maxOutputLength: MAX_DECOMPRESSED_STREAM_BYTES,
          }).toString("latin1");
        } catch {
          continue;
        }
      }
    } else {
      decoded = streamStr.slice(0, MAX_DECOMPRESSED_STREAM_BYTES);
    }
    if (decoded.includes("BT") && (decoded.includes("Tj") || decoded.includes("TJ"))) {
      const text = parsePdfContentStream(decoded);
      if (text) {
        extractedSections.push(text);
        totalChars += text.length;
      }
    }
  }

  // Fallback for minimalist PDFs without `<<...>>` immediately before stream
  if (extractedSections.length === 0 && raw.includes("BT")) {
    const fallback = parsePdfContentStream(raw.slice(0, MAX_DECOMPRESSED_STREAM_BYTES));
    if (fallback) extractedSections.push(fallback);
  }

  return extractedSections.join("\n\n").slice(0, MAX_TOTAL_TEXT_CHARS).trim();
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br\s*\/?)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractTextFromFileBuffer(filename: string, buf: Buffer, mime?: string): { text: string; format: string } {
  const format = normalizeSkillFormat(filename, mime);
  if (format === "pdf") {
    const extracted = extractPdfText(buf);
    return {
      format,
      text:
        extracted ||
        `Imported PDF reference document (${basename(filename)}). Review the attached PDF file directly in Skill Factory or agent workspace.`,
    };
  }
  const utf8 = buf.toString("utf8").replace(/\r\n/g, "\n");
  if (format === "html" || format === "htm") {
    return { format, text: stripHtmlTags(utf8) };
  }
  return { format, text: utf8.trim() };
}

function titleFromFilename(filename: string): string {
  const base = basename(filename, extname(filename))
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return "Imported Skill";
  return base
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function parseFrontmatter(text: string): { meta: Record<string, string>; body: string } {
  const match = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: text };
  const meta: Record<string, string> = {};
  for (const line of (match[1] ?? "").split("\n")) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && val) meta[key] = val;
  }
  return { meta, body: (match[2] ?? "").trim() };
}

function parseSimpleYaml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const idx = line.indexOf(":");
    if (idx <= 0 || /^\s/.test(line)) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const rest = line.slice(idx + 1).trim();
    if (rest === "|" || rest === ">") {
      const block: string[] = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]!) || lines[i + 1]!.trim() === "")) {
        block.push(lines[++i]!.replace(/^\s{2,4}/, ""));
      }
      out[key] = block.join("\n").trim();
    } else if (rest) {
      out[key] = rest.replace(/^["']|["']$/g, "");
    }
  }
  return out;
}

function parseTagList(raw: string | string[] | undefined, fallbackFormat: string): string[] {
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw
          .replace(/^\[|\]$/g, "")
          .split(/[,\s]+/)
          .map((s) => s.trim().replace(/^#/, ""))
      : [];
  const clean = Array.from(new Set([...items.map((t) => t.toLowerCase()).filter(Boolean), fallbackFormat])).slice(0, 8);
  return clean;
}

const VALID_CATEGORIES = new Set<NonNullable<Skill["category"]>>([
  "engineering",
  "design",
  "research",
  "social",
  "automation",
  "security",
  "general",
]);

export function parseSkillFromUploadedFile(input: {
  filename: string;
  mime?: string;
  buf: Buffer;
  categoryHint?: Skill["category"];
}): Skill {
  const { text, format } = extractTextFromFileBuffer(input.filename, input.buf, input.mime);
  const stamp = now();
  const baseName = titleFromFilename(input.filename);

  let name = baseName;
  let description = "";
  let instructions = text;
  let tags: string[] = [format];
  let category: Skill["category"] = input.categoryHint;
  let targets: ("agents" | "claude" | "gemini")[] = ["agents", "claude", "gemini"];

  if (format === "json") {
    try {
      const parsed = JSON.parse(text) as Partial<Skill>;
      if (typeof parsed.name === "string" && parsed.name.trim()) name = parsed.name.trim();
      if (typeof parsed.description === "string") description = parsed.description.trim();
      if (typeof parsed.instructions === "string" && parsed.instructions.trim()) instructions = parsed.instructions.trim();
      if (parsed.category && VALID_CATEGORIES.has(parsed.category)) category = parsed.category;
      if (Array.isArray(parsed.tags)) tags = parseTagList(parsed.tags, format);
      if (Array.isArray(parsed.targets) && parsed.targets.length > 0) targets = parsed.targets;
    } catch {
      // fall through as plain text
    }
  } else if (format === "yaml") {
    const y = parseSimpleYaml(text);
    if (y.name) name = y.name;
    if (y.description) description = y.description;
    if (y.instructions) instructions = y.instructions;
    if (y.category && VALID_CATEGORIES.has(y.category as NonNullable<Skill["category"]>)) {
      category = y.category as NonNullable<Skill["category"]>;
    }
    if (y.tags) tags = parseTagList(y.tags, format);
  } else {
    const { meta, body } = parseFrontmatter(text);
    if (meta.name) name = meta.name;
    if (meta.description) description = meta.description;
    if (meta.category && VALID_CATEGORIES.has(meta.category as NonNullable<Skill["category"]>)) {
      category = meta.category as NonNullable<Skill["category"]>;
    }
    if (meta.tags) tags = parseTagList(meta.tags, format);

    const bodyLines = body.split("\n");
    const headingMatch = bodyLines[0]?.match(/^#{1,2}\s+(.+)$/);
    if (!meta.name && headingMatch?.[1] && headingMatch[1].trim().length <= 72) {
      name = headingMatch[1].trim();
      instructions = bodyLines.slice(1).join("\n").trim() || body;
    } else if (!meta.name && (format === "txt" || format === "pdf")) {
      const firstLine = bodyLines[0]?.trim() ?? "";
      if (firstLine && firstLine.length >= 3 && firstLine.length <= 64 && !firstLine.endsWith(".")) {
        name = firstLine.replace(/^TITLE:\s*/i, "").trim() || baseName;
      }
      instructions = body;
    } else {
      instructions = body;
    }
  }

  if (!description) {
    const descLine = instructions
      .split("\n")
      .map((l) => l.replace(/^#+\s*/, "").replace(/^[-*]\s*/, "").trim())
      .find((l) => l.length > 8 && l.toLowerCase() !== name.toLowerCase());
    description = descLine ? (descLine.length > 140 ? `${descLine.slice(0, 137)}...` : descLine) : `Imported from ${basename(input.filename)}`;
  }

  const finalCategory = category ?? inferSkillCategory(`${name} ${description} ${instructions}`);
  const slug = slugify(name).slice(0, 32) || "imported";

  return compileSkillEngineering({
    id: id(`skill_${slug}`),
    name,
    description,
    instructions: instructions.trim() || `Follow ${name} guidelines from attached ${basename(input.filename)}.`,
    targets,
    builtin: false,
    category: finalCategory,
    tags,
    autoGenerated: false,
    sourceFormat: format,
    createdAt: stamp,
    updatedAt: stamp,
  });
}

function escapePdfString(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapTextLines(text: string, maxChars = 84): string[] {
  const out: string[] = [];
  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    if (!rawLine.trim()) {
      out.push("");
      continue;
    }
    const words = rawLine.split(/\s+/);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

/**
 * Generates a clean, valid %PDF-1.4 binary document for any OpenCrew Skill.
 */
export function buildSkillPdfBuffer(skill: Skill): Buffer {
  const lines: { text: string; bold?: boolean; size?: number }[] = [
    { text: skill.name, bold: true, size: 16 },
    { text: `Category: ${skill.category ?? "general"}   |   Targets: ${(skill.targets ?? ["agents"]).join(", ")}`, size: 9 },
    { text: "", size: 10 },
  ];
  if (skill.description) {
    lines.push({ text: "Description", bold: true, size: 11 });
    for (const l of wrapTextLines(skill.description, 82)) lines.push({ text: l, size: 10 });
    lines.push({ text: "", size: 10 });
  }
  if (skill.tags && skill.tags.length > 0) {
    lines.push({ text: `Tags: ${skill.tags.map((t) => `#${t}`).join(" ")}`, size: 9 });
    lines.push({ text: "", size: 10 });
  }
  lines.push({ text: "Instructions", bold: true, size: 11 });
  for (const l of wrapTextLines(skill.instructions || "", 84)) {
    lines.push({ text: l, size: 10 });
  }
  if (skill.files && skill.files.length > 0) {
    lines.push({ text: "", size: 10 });
    lines.push({ text: "Attached Files", bold: true, size: 11 });
    for (const f of skill.files) {
      lines.push({ text: `- ${f.name} (${f.format.toUpperCase()}, ${f.size} bytes)`, size: 9 });
    }
  }

  // Paginate lines (~46 lines per US Letter page)
  const pages: typeof lines[] = [];
  let cursor: typeof lines = [];
  for (const item of lines) {
    cursor.push(item);
    if (cursor.length >= 46) {
      pages.push(cursor);
      cursor = [];
    }
  }
  if (cursor.length > 0 || pages.length === 0) pages.push(cursor);

  // Build PDF objects: 1=Catalog, 2=Pages, 3=Helvetica, 4=Helvetica-Bold, then per page [PageObj, ContentObj]
  const objects: string[] = [];
  const pageRefs: number[] = [];

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(""); // placeholder for object 2 (Pages)
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);

  for (const pageLines of pages) {
    const pageObjId = objects.length + 1;
    const contentObjId = objects.length + 2;
    pageRefs.push(pageObjId);

    const ops: string[] = ["BT"];
    let y = 742;
    for (const line of pageLines) {
      const font = line.bold ? "/F2" : "/F1";
      const size = line.size ?? 10;
      const step = size >= 15 ? 22 : size >= 11 ? 16 : 14;
      if (line.text) {
        ops.push(`${font} ${size} Tf 1 0 0 1 54 ${y} Tm (${escapePdfString(line.text)}) Tj`);
      }
      y -= step;
    }
    ops.push("ET");
    const streamData = ops.join("\n");

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${Buffer.byteLength(streamData, "latin1")} >>\nstream\n${streamData}\nendstream\nendobj\n`,
    );
  }

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(" ")}] /Count ${pageRefs.length} >>\nendobj\n`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

export function serializeSkillExport(
  skill: Skill,
  format: SkillExportFormat,
): { filename: string; mime: string; content: Buffer } {
  const baseSlug = (slugify(skill.name) || "skill").replace(/[^a-zA-Z0-9._-]/g, "_") || "skill";
  if (format === "json") {
    return {
      filename: `${baseSlug}.json`,
      mime: "application/json; charset=utf-8",
      content: Buffer.from(JSON.stringify(skill, null, 2), "utf8"),
    };
  }
  if (format === "txt") {
    const lines = [
      `NAME: ${skill.name}`,
      `CATEGORY: ${skill.category ?? "general"}`,
      `DESCRIPTION: ${skill.description}`,
      `TAGS: ${(skill.tags ?? []).join(", ")}`,
      `TARGETS: ${(skill.targets ?? ["agents"]).join(", ")}`,
      "",
      "INSTRUCTIONS:",
      skill.instructions,
    ];
    if (skill.files && skill.files.length > 0) {
      lines.push("", "ATTACHED FILES:", ...skill.files.map((f) => `- ${f.name} (${f.format.toUpperCase()})`));
    }
    return {
      filename: `${baseSlug}.txt`,
      mime: "text/plain; charset=utf-8",
      content: Buffer.from(lines.join("\n"), "utf8"),
    };
  }
  if (format === "pdf") {
    return {
      filename: `${baseSlug}.pdf`,
      mime: "application/pdf",
      content: buildSkillPdfBuffer(skill),
    };
  }
  // Default: .md (SKILL.md frontmatter + Markdown)
  const md = [
    "---",
    `name: ${skill.name}`,
    `description: ${skill.description}`,
    `category: ${skill.category ?? "general"}`,
    `tags: [${(skill.tags ?? []).join(", ")}]`,
    `targets: [${(skill.targets ?? ["agents", "claude", "gemini"]).join(", ")}]`,
    "---",
    "",
    `# ${skill.name}`,
    "",
    skill.description ? `${skill.description}\n` : "",
    skill.instructions,
    ...(skill.files && skill.files.length > 0
      ? ["", "## Attached Reference Files", ...skill.files.map((f) => `- ${f.name} (${f.format.toUpperCase()})`)]
      : []),
    "",
  ].join("\n");
  return {
    filename: `${baseSlug}.md`,
    mime: "text/markdown; charset=utf-8",
    content: Buffer.from(md, "utf8"),
  };
}
