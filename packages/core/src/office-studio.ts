import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as docx from "docx";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import PptxGenJS from "pptxgenjs";
import * as pdfLib from "pdf-lib";
import { readPsd, type Layer } from "ag-psd";
import { resolveRealPathInsideRootSync } from "./path-safety";

export interface OfficeTargetContext {
  workspacePath?: string;
  dataDir?: string;
  allowedRoots?: string[];
}

/**
 * Resolves a local file path safely inside the agent workspace, OpenCrew uploads dir,
 * user home Desktop/Documents/Downloads, or explicitly permitted OPENCREW_LOCAL_ROOTS
 * while blocking traversal & symlink escapes.
 */
export function resolveOfficeTargetPath(filePath: string, ctx: OfficeTargetContext = {}): string {
  const clean = filePath.trim();
  if (!clean || clean.includes("\0")) throw new Error("Target file path is required");
  const baseDir = ctx.workspacePath ? path.resolve(ctx.workspacePath) : process.cwd();
  const resolved = path.isAbsolute(clean) ? path.resolve(clean) : path.resolve(baseDir, clean);

  const envRoots = (process.env.OPENCREW_LOCAL_ROOTS ?? "")
    .split(path.delimiter)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => path.resolve(p));

  const resolvedDataDir = (ctx.dataDir ?? process.env.OPENCREW_DATA_DIR ?? "").trim();
  const uploadsRoot = resolvedDataDir ? path.join(path.resolve(resolvedDataDir), "uploads") : "";
  const explicitUploads = (process.env.OPENCREW_UPLOADS_DIR ?? "").trim();
  const home = os.homedir();
  const allowed = [
    baseDir,
    ...(uploadsRoot ? [uploadsRoot] : []),
    ...(explicitUploads ? [path.resolve(explicitUploads)] : []),
    ...(ctx.allowedRoots ?? []).map((p) => path.resolve(p)),
    ...envRoots,
    path.join(home, "Desktop"),
    path.join(home, "Documents"),
    path.join(home, "Downloads"),
    ...(ctx.workspacePath ? [] : [os.tmpdir()]),
  ];

  const matchedRoot = allowed.find((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`));
  if (!matchedRoot) {
    throw new Error(
      `Path "${resolved}" is outside workspace/uploads/Documents/Desktop/Downloads. Add its directory to OPENCREW_LOCAL_ROOTS to grant local access.`,
    );
  }
  return resolveRealPathInsideRootSync(matchedRoot, resolved, { allowMissingLeaf: true });
}

/** Atomically create a new output without clobbering an existing path. */
async function writeNewOfficeFile(target: string, data: Uint8Array): Promise<void> {
  try {
    await fsp.writeFile(target, data, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Output already exists: ${target}. Choose a new file name; create tools do not overwrite files.`);
    }
    throw error;
  }
}

export interface DocxSectionSpec {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: { headers: string[]; rows: string[][] };
}

export async function createDocxFile(input: {
  filePath: string;
  title: string;
  subtitle?: string;
  sections: DocxSectionSpec[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; bytes: number; sections: number }> {
  const target = resolveOfficeTargetPath(input.filePath, input.ctx);
  await fsp.mkdir(path.dirname(target), { recursive: true });

  const children: (docx.Paragraph | docx.Table)[] = [
    new docx.Paragraph({
      text: input.title,
      heading: docx.HeadingLevel.TITLE,
      spacing: { after: 160 },
    }),
  ];

  if (input.subtitle) {
    children.push(
      new docx.Paragraph({
        children: [new docx.TextRun({ text: input.subtitle, italics: true, color: "555555" })],
        spacing: { after: 240 },
      }),
    );
  }

  for (const sec of input.sections) {
    if (sec.heading) {
      children.push(
        new docx.Paragraph({
          text: sec.heading,
          heading: docx.HeadingLevel.HEADING_1,
          spacing: { before: 220, after: 100 },
        }),
      );
    }
    for (const para of sec.paragraphs ?? []) {
      children.push(
        new docx.Paragraph({
          children: [new docx.TextRun(para)],
          spacing: { after: 120 },
        }),
      );
    }
    for (const bullet of sec.bullets ?? []) {
      children.push(
        new docx.Paragraph({
          text: bullet,
          bullet: { level: 0 },
          spacing: { after: 60 },
        }),
      );
    }
    if (sec.table && sec.table.headers.length > 0) {
      const headerRow = new docx.TableRow({
        tableHeader: true,
        children: sec.table.headers.map(
          (h) =>
            new docx.TableCell({
              shading: { fill: "EEF2FF" },
              children: [new docx.Paragraph({ children: [new docx.TextRun({ text: h, bold: true })] })],
            }),
        ),
      });
      const bodyRows = sec.table.rows.map(
        (row) =>
          new docx.TableRow({
            children: sec.table!.headers.map(
              (_, colIdx) =>
                new docx.TableCell({
                  children: [new docx.Paragraph(String(row[colIdx] ?? ""))],
                }),
            ),
          }),
      );
      children.push(
        new docx.Table({
          width: { size: 100, type: docx.WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows],
        }),
      );
    }
  }

  const doc = new docx.Document({
    creator: "OpenCrew Office Studio (MIT)",
    title: input.title,
    sections: [{ children }],
  });
  const buf = await docx.Packer.toBuffer(doc);
  await writeNewOfficeFile(target, buf);
  return { path: target, bytes: buf.byteLength, sections: input.sections.length };
}

export async function readDocxFile(filePath: string, ctx?: OfficeTargetContext): Promise<{ path: string; text: string; wordCount: number }> {
  const target = resolveOfficeTargetPath(filePath, ctx);
  const res = await mammoth.extractRawText({ path: target });
  const text = res.value.trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  return { path: target, text, wordCount };
}

export async function appendDocxSections(input: {
  filePath: string;
  /** Optional new destination; never modifies the source document. */
  outputFilePath?: string;
  sections: DocxSectionSpec[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; originalPath: string; bytes: number; totalWords: number; warning: string }> {
  const existing = await readDocxFile(input.filePath, input.ctx);
  const existingParas = existing.text
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parsed = path.parse(existing.path);
  const outputFilePath = input.outputFilePath?.trim() || path.join(parsed.dir, `${parsed.name}.appended.docx`);
  const result = await createDocxFile({
    filePath: outputFilePath,
    title: path.basename(existing.path, path.extname(existing.path)),
    sections: [
      { heading: "Existing Content", paragraphs: existingParas },
      ...input.sections,
    ],
    ctx: input.ctx,
  });
  const updated = await readDocxFile(result.path, input.ctx);
  return {
    path: result.path, originalPath: existing.path, bytes: result.bytes, totalWords: updated.wordCount,
    warning: "The original was not modified. The new document is rebuilt from extracted plain text; original formatting, images, tables and other non-text content may be lost. Review before use.",
  };
}

export type ExcelCellInput = string | number | boolean | null | { formula: string; numFmt?: string };
export type OfficeHighlightTone = "red" | "yellow" | "green" | "blue";

export interface ExcelSectionSpec {
  title?: string;
  headers: string[];
  rows: ExcelCellInput[][];
  rowHighlights?: (OfficeHighlightTone | null | undefined)[];
  totalRow?: { label: string; countColumnIndex?: number; note?: string };
  columnFormats?: Record<number, string>;
}

export interface ExcelSheetSpec {
  name: string;
  headers?: string[];
  rows?: ExcelCellInput[][];
  sections?: ExcelSectionSpec[];
  columnFormats?: Record<number, string>;
}

const HIGHLIGHT_STYLES: Record<OfficeHighlightTone, { fill: string; text: string }> = {
  red: { fill: "FFFEE2E2", text: "FF991B1B" },
  yellow: { fill: "FFFEF9C3", text: "FF854D0E" },
  green: { fill: "FFDCFCE7", text: "FF166534" },
  blue: { fill: "FFDBEAFE", text: "FF1E40AF" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

function normalizeCellValue(cell: ExcelCellInput): string | number | boolean | null | { formula: string } {
  if (cell && typeof cell === "object" && "formula" in cell) {
    return { formula: cell.formula.replace(/^=/, "") };
  }
  return cell ?? null;
}

function excelColLetter(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s || "A";
}

function writeSectionToWorksheet(
  ws: ExcelJS.Worksheet,
  sec: ExcelSectionSpec,
  colWidths: number[],
  sheetColumnFormats?: Record<number, string>,
): number {
  const colCount = Math.max(sec.headers.length, 1);
  if (sec.title) {
    const titleRow = ws.addRow([sec.title]);
    if (colCount > 1) ws.mergeCells(titleRow.number, 1, titleRow.number, colCount);
    const titleCell = titleRow.getCell(1);
    titleCell.font = { bold: true, size: 12, color: { argb: "FF0F172A" } };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    titleRow.height = 22;
  }

  const headerRow = ws.addRow(sec.headers);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.height = 20;
  headerRow.eachCell((cell, idx) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
    const labelLen = String(sec.headers[idx - 1] ?? "").length;
    colWidths[idx - 1] = Math.max(colWidths[idx - 1] ?? 14, labelLen + 5);
  });

  const firstDataRowNum = headerRow.number + 1;
  const rows = sec.rows ?? [];
  rows.forEach((rawRow, rIdx) => {
    const padded = Array.from({ length: colCount }, (_, ci) => normalizeCellValue(rawRow[ci] ?? null));
    const added = ws.addRow(padded);
    const tone = sec.rowHighlights?.[rIdx] ?? null;
    const toneStyle = tone ? HIGHLIGHT_STYLES[tone] : null;
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const colCell = added.getCell(cIdx + 1);
      const rawCell = rawRow[cIdx];
      if (rawCell && typeof rawCell === "object" && "formula" in rawCell && rawCell.numFmt) {
        colCell.numFmt = rawCell.numFmt;
      } else if (sec.columnFormats?.[cIdx] ?? sheetColumnFormats?.[cIdx]) {
        colCell.numFmt = sec.columnFormats?.[cIdx] ?? sheetColumnFormats?.[cIdx]!;
      }
      colCell.border = THIN_BORDER;
      colCell.alignment = { vertical: "middle" };
      if (toneStyle) {
        colCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: toneStyle.fill } };
        colCell.font = { color: { argb: toneStyle.text }, bold: true };
      }
      const valStr = rawCell && typeof rawCell === "object" && "formula" in rawCell ? "" : String(rawCell ?? "");
      colWidths[cIdx] = Math.max(colWidths[cIdx] ?? 14, Math.min(44, valStr.length + 4));
    }
  });

  if (sec.totalRow) {
    const lastDataRowNum = firstDataRowNum + Math.max(rows.length - 1, 0);
    const countCol = Math.min(Math.max(sec.totalRow.countColumnIndex ?? colCount - 1, 0), colCount - 1);
    const totalCells: ExcelCellInput[] = Array.from({ length: colCount }, () => "");
    totalCells[Math.min(1, colCount - 1)] = sec.totalRow.label || "Total";
    if (rows.length > 0) {
      totalCells[countCol] = { formula: `COUNTA(A${firstDataRowNum}:A${lastDataRowNum})` };
    } else {
      totalCells[countCol] = 0;
    }
    if (sec.totalRow.note && colCount > 2) {
      const noteCol = countCol === colCount - 1 ? Math.max(0, colCount - 2) : colCount - 1;
      if (!totalCells[noteCol]) totalCells[noteCol] = sec.totalRow.note;
    }
    const totRow = ws.addRow(totalCells.map(normalizeCellValue));
    totRow.font = { bold: true };
    totRow.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      cell.border = THIN_BORDER;
    });
  }

  return rows.length;
}

export async function createXlsxFile(input: {
  filePath: string;
  sheets: ExcelSheetSpec[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; bytes: number; sheets: { name: string; rows: number; sections: number }[] }> {
  const target = resolveOfficeTargetPath(input.filePath, input.ctx);
  await fsp.mkdir(path.dirname(target), { recursive: true });

  const wb = new ExcelJS.Workbook();
  wb.creator = "OpenCrew Office Studio (MIT)";
  wb.created = new Date();

  const summary: { name: string; rows: number; sections: number }[] = [];
  for (const sheetSpec of input.sheets) {
    const ws = wb.addWorksheet(sheetSpec.name.slice(0, 31) || "Sheet1");
    const colWidths: number[] = [];

    if (Array.isArray(sheetSpec.sections) && sheetSpec.sections.length > 0) {
      let totalRows = 0;
      sheetSpec.sections.forEach((sec, idx) => {
        totalRows += writeSectionToWorksheet(ws, sec, colWidths, sheetSpec.columnFormats);
        if (idx < sheetSpec.sections!.length - 1) ws.addRow([]);
      });
      colWidths.forEach((w, idx) => {
        ws.getColumn(idx + 1).width = Math.min(46, Math.max(14, w));
      });
      summary.push({ name: ws.name, rows: totalRows, sections: sheetSpec.sections.length });
    } else {
      ws.views = [{ state: "frozen", ySplit: 1 }];
      const headers = sheetSpec.headers ?? [];
      const rows = sheetSpec.rows ?? [];
      const count = writeSectionToWorksheet(
        ws,
        { headers, rows, columnFormats: sheetSpec.columnFormats },
        colWidths,
        sheetSpec.columnFormats,
      );
      colWidths.forEach((w, idx) => {
        ws.getColumn(idx + 1).width = Math.min(46, Math.max(14, w));
      });
      summary.push({ name: ws.name, rows: count, sections: 1 });
    }
  }

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  await writeNewOfficeFile(target, bytes);
  return { path: target, bytes: bytes.byteLength, sheets: summary };
}

export async function createMultiTableXlsxFile(input: {
  filePath: string;
  sheetName?: string;
  sections: ExcelSectionSpec[];
  extraSheets?: ExcelSheetSpec[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; bytes: number; sheets: { name: string; rows: number; sections: number }[] }> {
  return createXlsxFile({
    filePath: input.filePath,
    sheets: [
      {
        name: input.sheetName || "Tables",
        sections: input.sections,
      },
      ...(input.extraSheets ?? []),
    ],
    ctx: input.ctx,
  });
}

export async function readXlsxFile(filePath: string, ctx?: OfficeTargetContext): Promise<{
  path: string;
  sheets: { name: string; rowCount: number; previewRows: unknown[][] }[];
}> {
  const target = resolveOfficeTargetPath(filePath, ctx);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(target);
  const sheets = wb.worksheets.map((ws) => {
    const previewRows: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber <= 50) {
        const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
        previewRows.push(vals);
      }
    });
    return {
      name: ws.name,
      rowCount: ws.rowCount,
      previewRows,
    };
  });
  return { path: target, sheets };
}

export async function editXlsxCells(input: {
  filePath: string;
  /** Optional new output path; the source workbook is not changed. */
  outputFilePath?: string;
  sheetName?: string;
  edits: { cell: string; value?: string | number | boolean | null; formula?: string; numFmt?: string }[];
  appendRows?: (string | number | boolean | null)[][];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; originalPath: string; bytes: number; editsApplied: number; warning: string }> {
  const source = resolveOfficeTargetPath(input.filePath, input.ctx);
  const parsed = path.parse(source);
  const target = resolveOfficeTargetPath(input.outputFilePath?.trim() || path.join(parsed.dir, `${parsed.name}.edited.xlsx`), input.ctx);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(source);
  const ws = input.sheetName ? wb.getWorksheet(input.sheetName) : wb.worksheets[0];
  if (!ws) throw new Error(input.sheetName ? `Worksheet not found: ${input.sheetName}` : "Workbook has no worksheets to edit");

  let applied = 0;
  for (const edit of input.edits) {
    const c = ws.getCell(edit.cell);
    if (edit.formula) {
      c.value = { formula: edit.formula.replace(/^=/, "") };
    } else if (edit.value !== undefined) {
      c.value = edit.value;
    }
    if (edit.numFmt) c.numFmt = edit.numFmt;
    applied += 1;
  }
  for (const row of input.appendRows ?? []) {
    ws.addRow(row);
    applied += 1;
  }

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  await fsp.mkdir(path.dirname(target), { recursive: true });
  await writeNewOfficeFile(target, bytes);
  return {
    path: target, originalPath: source, bytes: bytes.byteLength, editsApplied: applied,
    warning: "The original was not modified. ExcelJS may not preserve every workbook feature; formulas are not recalculated. Review the new workbook before use.",
  };
}

export interface PptxSlideSpec {
  title: string;
  subtitle?: string;
  bullets?: string[];
  notes?: string;
}

export async function createPptxFile(input: {
  filePath: string;
  title: string;
  slides: PptxSlideSpec[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; bytes: number; slideCount: number }> {
  const target = resolveOfficeTargetPath(input.filePath, input.ctx);
  await fsp.mkdir(path.dirname(target), { recursive: true });

  const pptx = new PptxGenJS();
  pptx.title = input.title;
  pptx.author = "OpenCrew Office Studio (MIT)";
  pptx.layout = "LAYOUT_WIDE";

  for (const s of input.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: "0F172A" };
    slide.addText(s.title, {
      x: 0.6,
      y: 0.45,
      w: 11.8,
      h: 0.8,
      fontSize: 26,
      bold: true,
      color: "F8FAFC",
    });
    if (s.subtitle) {
      slide.addText(s.subtitle, {
        x: 0.6,
        y: 1.25,
        w: 11.8,
        h: 0.5,
        fontSize: 14,
        color: "94A3B8",
      });
    }
    if (s.bullets && s.bullets.length > 0) {
      slide.addText(
        s.bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        {
          x: 0.7,
          y: s.subtitle ? 1.9 : 1.5,
          w: 11.5,
          h: 4.8,
          fontSize: 16,
          color: "E2E8F0",
          valign: "top",
        },
      );
    }
    if (s.notes) slide.addNotes(s.notes);
  }

  const output = await pptx.write({ outputType: "nodebuffer" });
  if (!(output instanceof Uint8Array)) throw new Error("Unable to generate presentation buffer");
  await writeNewOfficeFile(target, output);
  return { path: target, bytes: output.byteLength, slideCount: input.slides.length };
}

export async function createPdfFile(input: {
  filePath: string;
  title: string;
  pages: { heading?: string; body?: string; lines?: string[] }[];
  ctx?: OfficeTargetContext;
}): Promise<{ path: string; bytes: number; pageCount: number }> {
  const target = resolveOfficeTargetPath(input.filePath, input.ctx);
  await fsp.mkdir(path.dirname(target), { recursive: true });

  const doc = await pdfLib.PDFDocument.create();
  doc.setTitle(input.title);
  doc.setCreator("OpenCrew Office Studio (MIT)");
  const font = await doc.embedFont(pdfLib.StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(pdfLib.StandardFonts.HelveticaBold);

  for (const spec of input.pages) {
    const page = doc.addPage([612, 792]);
    let y = 740;
    if (spec.heading) {
      page.drawText(spec.heading.slice(0, 100), { x: 50, y, size: 18, font: boldFont, color: pdfLib.rgb(0.08, 0.1, 0.18) });
      y -= 30;
    }
    const rawBody = spec.body ?? (Array.isArray(spec.lines) ? spec.lines.join("\n") : "");
    const lines = rawBody.split(/\r?\n/);
    for (const rawLine of lines) {
      const wrapped = rawLine.match(/.{1,85}(\s|$)/g) ?? [rawLine];
      for (const line of wrapped) {
        if (y < 60) break;
        page.drawText(line.trimEnd(), { x: 50, y, size: 11, font, color: pdfLib.rgb(0.15, 0.18, 0.25) });
        y -= 16;
      }
    }
  }

  const pdfBytes = await doc.save();
  await writeNewOfficeFile(target, pdfBytes);
  return { path: target, bytes: pdfBytes.byteLength, pageCount: doc.getPageCount() };
}

export interface PsdLayerSummary {
  name: string;
  hidden: boolean;
  opacity: number;
  blendMode?: string;
  bounds?: { left: number; top: number; right: number; bottom: number };
  text?: string;
  children?: PsdLayerSummary[];
}

function summarizePsdLayer(layer: Layer): PsdLayerSummary {
  return {
    name: layer.name ?? "Layer",
    hidden: Boolean(layer.hidden),
    opacity: typeof layer.opacity === "number" ? Number(layer.opacity.toFixed(2)) : 1,
    blendMode: layer.blendMode,
    bounds:
      typeof layer.left === "number" && typeof layer.top === "number"
        ? {
            left: layer.left,
            top: layer.top,
            right: layer.right ?? layer.left,
            bottom: layer.bottom ?? layer.top,
          }
        : undefined,
    text: layer.text?.text,
    children: layer.children?.map(summarizePsdLayer),
  };
}

export async function inspectPsdFile(filePath: string, ctx?: OfficeTargetContext): Promise<{
  path: string;
  width: number;
  height: number;
  channels: number;
  bitsPerChannel: number;
  layers: PsdLayerSummary[];
}> {
  const target = resolveOfficeTargetPath(filePath, ctx);
  const buf = fs.readFileSync(target);
  const psd = readPsd(buf, { skipLayerImageData: true, skipCompositeImageData: true, skipThumbnail: true });
  return {
    path: target,
    width: psd.width,
    height: psd.height,
    channels: psd.channels ?? 0,
    bitsPerChannel: psd.bitsPerChannel ?? 8,
    layers: (psd.children ?? []).map(summarizePsdLayer),
  };
}

export interface PdfExtractedCell {
  x: number;
  text: string;
}

export interface PdfExtractedRow {
  page: number;
  y: number;
  cells: PdfExtractedCell[];
  highlight?: OfficeHighlightTone;
}

export interface PdfTableSection {
  title?: string;
  page: number;
  headers: string[];
  rows: { cells: string[]; highlight?: OfficeHighlightTone }[];
  reportedTotal?: number | null;
}

export interface PdfReadResult {
  path: string;
  pageCount: number;
  isScanned: boolean;
  hasImages: boolean;
  extractedTextLength: number;
  pages: {
    page: number;
    text: string;
    rows: PdfExtractedRow[];
  }[];
  tables: PdfTableSection[];
  renderedPageImages: string[];
}

function classifyRgbTone(r: number, g: number, b: number): OfficeHighlightTone | undefined {
  if (r > 0.72 && r - Math.max(g, b) >= 0.14) return "red";
  if (r > 0.72 && g > 0.65 && Math.min(r, g) - b >= 0.14) return "yellow";
  if (g > 0.6 && g - r >= 0.1 && g - b >= 0.06) return "green";
  if (b > 0.7 && b - r >= 0.1) return "blue";
  return undefined;
}

interface PdfFilledRect {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: OfficeHighlightTone;
}

function extractPdfFilledRects(rawStream: string): PdfFilledRect[] {
  // Strip text object bodies so text strings never spoof graphics operators
  const gfx = rawStream.replace(/(?:^|[\r\n\s])BT(?=[\r\n\s])[\s\S]*?(?:[\r\n\s])ET(?=$|[\r\n\s])/g, "\n");
  const tokens = gfx.match(/\/[^\s[\]()<>]+|[\[\]]|[+-]?(?:\d+\.?\d*|\.\d+)|[A-Za-z*]+/g) ?? [];
  const fills: PdfFilledRect[] = [];
  const stack: { rg: [number, number, number] | null; tx: number; ty: number }[] = [];
  let rg: [number, number, number] | null = null;
  let tx = 0;
  let ty = 0;
  let nums: number[] = [];
  let pathPts: { x: number; y: number }[] = [];
  let pendingRects: { x: number; y: number; w: number; h: number }[] = [];

  for (const tok of tokens) {
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(tok)) {
      nums.push(parseFloat(tok));
      if (nums.length > 12) nums = nums.slice(-12);
      continue;
    }
    if (tok === "q") {
      stack.push({ rg, tx, ty });
    } else if (tok === "Q") {
      const prev = stack.pop();
      if (prev) {
        rg = prev.rg;
        tx = prev.tx;
        ty = prev.ty;
      }
      pathPts = [];
      pendingRects = [];
    } else if (tok === "rg" && nums.length >= 3) {
      rg = [nums[nums.length - 3]!, nums[nums.length - 2]!, nums[nums.length - 1]!];
    } else if (tok === "cm" && nums.length >= 6) {
      tx += nums[nums.length - 2]!;
      ty += nums[nums.length - 1]!;
    } else if (tok === "re" && nums.length >= 4) {
      pendingRects.push({
        x: nums[nums.length - 4]! + tx,
        y: nums[nums.length - 3]! + ty,
        w: nums[nums.length - 2]!,
        h: nums[nums.length - 1]!,
      });
    } else if ((tok === "m" || tok === "l") && nums.length >= 2) {
      pathPts.push({ x: nums[nums.length - 2]! + tx, y: nums[nums.length - 1]! + ty });
    } else if (tok === "f" || tok === "f*" || tok === "F" || tok === "B" || tok === "B*") {
      const tone = rg ? classifyRgbTone(rg[0], rg[1], rg[2]) : undefined;
      if (tone) {
        for (const r of pendingRects) {
          const rw = Math.abs(r.w);
          const rh = Math.abs(r.h);
          const rx = r.w < 0 ? r.x + r.w : r.x;
          const ry = r.h < 0 ? r.y + r.h : r.y;
          if (rw > 40 && rh > 2) fills.push({ x: rx, y: ry, w: rw, h: rh, tone });
        }
        if (pathPts.length >= 3) {
          const xs = pathPts.map((p) => p.x);
          const ys = pathPts.map((p) => p.y);
          const minX = Math.min(...xs);
          const maxX = Math.max(...xs);
          const minY = Math.min(...ys);
          const maxY = Math.max(...ys);
          const rw = maxX - minX;
          const rh = maxY - minY;
          if (rw > 40 && rh > 2) fills.push({ x: minX, y: minY, w: rw, h: rh, tone });
        }
      }
      pathPts = [];
      pendingRects = [];
    } else if (tok === "n" || tok === "S" || tok === "s" || tok === "b" || tok === "b*") {
      if ((tok === "b" || tok === "b*") && rg) {
        const tone = classifyRgbTone(rg[0], rg[1], rg[2]);
        if (tone && pendingRects.length > 0) {
          for (const r of pendingRects) {
            if (Math.abs(r.w) > 40 && Math.abs(r.h) > 2) {
              fills.push({ x: r.x, y: r.y, w: Math.abs(r.w), h: Math.abs(r.h), tone });
            }
          }
        }
      }
      pathPts = [];
      pendingRects = [];
    }
    nums = [];
  }
  return fills;
}

function decodePdfLiteralStrings(block: string): string {
  let text = "";
  let i = 0;
  while (i < block.length) {
    if (block[i] === "(") {
      i++;
      let buf = "";
      let depth = 1;
      while (i < block.length && depth > 0) {
        const ch = block[i++];
        if (ch === "\\" && i < block.length) {
          const esc = block[i++] ?? "";
          if (esc === "n") buf += "\n";
          else if (esc === "r") buf += "\r";
          else if (esc === "t") buf += "\t";
          else if (esc === "b") buf += "\b";
          else if (esc === "f") buf += "\f";
          else if (/[0-7]/.test(esc)) {
            let oct = esc;
            for (let k = 0; k < 2 && i < block.length && /[0-7]/.test(block[i] ?? ""); k++) {
              oct += block[i++] ?? "";
            }
            buf += String.fromCharCode(parseInt(oct, 8));
          } else {
            buf += esc;
          }
        } else if (ch === "(") {
          depth++;
          buf += "(";
        } else if (ch === ")") {
          depth--;
          if (depth > 0) buf += ")";
        } else {
          buf += ch;
        }
      }
      text += buf;
    } else {
      i++;
    }
  }
  if (!text) {
    // Fallback for simple hex-encoded strings <...> Tj/TJ
    const hexMatches = block.match(/<([0-9A-Fa-f]{2,})>\s*(?:Tj|TJ)/g) ?? [];
    for (const hm of hexMatches) {
      const hex = hm.replace(/[^0-9A-Fa-f]/g, "");
      for (let k = 0; k + 1 < hex.length; k += 2) {
        const code = parseInt(hex.slice(k, k + 2), 16);
        if (code >= 32 && code <= 126) text += String.fromCharCode(code);
      }
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

function isLikelyHeaderRow(cells: PdfExtractedCell[]): boolean {
  const joined = cells.map((c) => c.text).join(" ").trim();
  if (!joined) return false;
  // Data IDs, phone numbers, times, or dates strongly indicate a data row
  if (/\bSE\d{4,}\b|\bE\d{8,}\b|\b[NP]\d{5,}\b|\+\d{1,4}\s+\d{2}|\b\d{1,2}[.:]\d{2}(?:AM|PM)\b/i.test(joined)) {
    return false;
  }
  return /\b(name|passport|se\s*number|company|date|time|status|collected|applied|appointment|whats\s*app|e\s*number|email|phone|id|role|department|country|remarks?|notes?)\b/i.test(
    joined,
  );
}

function clusterXCenters(xs: number[], mergeGap = 18): number[] {
  if (xs.length === 0) return [];
  const sorted = [...xs].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]!]];
  for (let i = 1; i < sorted.length; i++) {
    const x = sorted[i]!;
    const last = clusters[clusters.length - 1]!;
    const avg = last.reduce((s, v) => s + v, 0) / last.length;
    if (x - avg <= mergeGap) last.push(x);
    else clusters.push([x]);
  }
  return clusters.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
}

function assignColumnIndex(x: number, centers: number[]): number {
  if (centers.length <= 1) return 0;
  for (let i = 0; i < centers.length - 1; i++) {
    const mid = (centers[i]! + centers[i + 1]!) / 2;
    if (x < mid) return i;
  }
  return centers.length - 1;
}

interface RawPdfTableSection {
  title?: string;
  page: number;
  headerRows: PdfExtractedRow[];
  dataRows: PdfExtractedRow[];
  reportedTotal?: number | null;
}

function finalizePdfTableSection(raw: RawPdfTableSection, inheritedHeaders?: string[]): PdfTableSection | null {
  if (raw.dataRows.length === 0 && raw.headerRows.length === 0) return null;
  const dataXs = raw.dataRows.flatMap((r) => r.cells.map((c) => c.x));
  const dataCols = clusterXCenters(dataXs, 26);
  let centers = [...dataCols];

  // Append any rightmost header column (e.g. an empty "Visa Status" column in data rows)
  for (const hr of raw.headerRows) {
    for (const c of hr.cells) {
      if (centers.length === 0 || c.x - centers[centers.length - 1]! > 40) {
        if (!centers.some((existing) => Math.abs(existing - c.x) <= 22)) {
          centers.push(c.x);
          centers.sort((a, b) => a - b);
        }
      }
    }
  }
  if (centers.length === 0) return null;

  let headers: string[];
  if (raw.headerRows.length > 0) {
    const cols: string[][] = Array.from({ length: centers.length }, () => []);
    for (const hr of raw.headerRows) {
      for (const c of hr.cells) {
        const idx = assignColumnIndex(c.x, centers);
        cols[idx]!.push(c.text);
      }
    }
    headers = cols.map((parts, idx) => parts.join(" ").replace(/\s+/g, " ").trim() || `Column ${idx + 1}`);
  } else if (inheritedHeaders && inheritedHeaders.length === centers.length) {
    headers = [...inheritedHeaders];
  } else if (inheritedHeaders && inheritedHeaders.length > 0) {
    headers = centers.map((_, idx) => inheritedHeaders[idx] ?? `Column ${idx + 1}`);
  } else {
    headers = centers.map((_, idx) => `Column ${idx + 1}`);
  }

  const rows = raw.dataRows.map((r) => {
    const rowCells = Array.from({ length: centers.length }, () => "");
    for (const c of r.cells) {
      const idx = assignColumnIndex(c.x, centers);
      rowCells[idx] = rowCells[idx] ? `${rowCells[idx]} ${c.text}`.trim() : c.text;
    }
    return { cells: rowCells, ...(r.highlight ? { highlight: r.highlight } : {}) };
  });

  return {
    ...(raw.title ? { title: raw.title } : {}),
    page: raw.page,
    headers,
    rows,
    ...(raw.reportedTotal !== undefined ? { reportedTotal: raw.reportedTotal } : {}),
  };
}

export async function readPdfFile(
  filePath: string,
  options?: { maxPages?: number; renderScannedPages?: boolean; ctx?: OfficeTargetContext },
): Promise<PdfReadResult> {
  const target = resolveOfficeTargetPath(filePath, options?.ctx);
  const bytes = await fsp.readFile(target);
  const doc = await pdfLib.PDFDocument.load(bytes);
  const pdfPages = doc.getPages();
  const limit = Math.min(pdfPages.length, Math.max(1, options?.maxPages ?? pdfPages.length));

  let hasImages = false;
  let extractedTextLength = 0;
  const pages: PdfReadResult["pages"] = [];
  const rawSections: RawPdfTableSection[] = [];
  let activeSection: RawPdfTableSection | null = null;
  let lastKnownHeaders: string[] | undefined;

  for (let pi = 0; pi < limit; pi++) {
    const page = pdfPages[pi]!;
    const contents = page.node.Contents();
    const streams: pdfLib.PDFRawStream[] = [];
    if (contents instanceof pdfLib.PDFRawStream) streams.push(contents);
    else if (contents instanceof pdfLib.PDFArray) {
      for (let k = 0; k < contents.size(); k++) {
        const obj = contents.lookup(k);
        if (obj instanceof pdfLib.PDFRawStream) streams.push(obj);
      }
    }

    let raw = "";
    for (const st of streams) {
      raw += `${Buffer.from(pdfLib.decodePDFRawStream(st).decode()).toString("latin1")}\n`;
    }
    const resources = page.node.Resources();
    if (resources?.lookup(pdfLib.PDFName.of("XObject")) || /\/(?:Im\w*|X\w*)\s+Do\b/.test(raw)) {
      hasImages = true;
    }

    const fills = extractPdfFilledRects(raw);

    const items: { x: number; y: number; text: string }[] = [];
    const btRe = /(?:^|[\r\n\s])BT(?=[\r\n\s])([\s\S]*?)(?:[\r\n\s])ET(?=$|[\r\n\s])/g;
    let m: RegExpExecArray | null;
    while ((m = btRe.exec(raw)) !== null) {
      const block = m[1]!;
      let x = 0;
      let y = 0;
      const tmRe = /([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm\b/g;
      let tm: RegExpExecArray | null;
      let hasTm = false;
      while ((tm = tmRe.exec(block)) !== null) {
        x = parseFloat(tm[5]!);
        y = parseFloat(tm[6]!);
        hasTm = true;
      }
      if (!hasTm) {
        const tdMatch = block.match(/([-\d.]+)\s+([-\d.]+)\s+(?:Td|TD)\b/);
        if (tdMatch) {
          x = parseFloat(tdMatch[1]!);
          y = parseFloat(tdMatch[2]!);
        }
      }
      const clean = decodePdfLiteralStrings(block);
      if (clean) {
        items.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, text: clean });
      }
    }

    items.sort((a, b) => b.y - a.y);
    const rows: PdfExtractedRow[] = [];
    for (const it of items) {
      const existing = rows.find((r) => Math.abs(r.y - it.y) <= 4.5);
      if (existing) existing.cells.push({ x: it.x, text: it.text });
      else rows.push({ page: pi + 1, y: it.y, cells: [{ x: it.x, text: it.text }] });
    }
    for (const r of rows) {
      r.cells.sort((a, b) => a.x - b.x);
      const matchedFill = fills.find((f) => r.y >= f.y - 2 && r.y <= f.y + f.h + 2 && f.w > 80);
      if (matchedFill?.tone) r.highlight = matchedFill.tone;
    }

    const pageText = rows.map((r) => r.cells.map((c) => c.text).join(" | ")).join("\n");
    extractedTextLength += pageText.replace(/\s+/g, "").length;
    pages.push({ page: pi + 1, text: pageText, rows });

    // Segment rows into tables
    for (const r of rows) {
      const joined = r.cells.map((c) => c.text).join(" ").trim();
      const isSectionBanner =
        r.cells.length === 1 &&
        (/^(?:Appointment Date|Section|Table|Schedule|Batch|Date)\s*:/i.test(joined) ||
          (/^[A-Z0-9\s\-:/()]{12,}$/.test(joined) && !isLikelyHeaderRow(r.cells) && !/\bSE\d{4,}\b/.test(joined)));
      if (isSectionBanner) {
        if (activeSection && activeSection.dataRows.length > 0) {
          const finalizedPreview = finalizePdfTableSection(activeSection, lastKnownHeaders);
          if (finalizedPreview) lastKnownHeaders = finalizedPreview.headers;
          rawSections.push(activeSection);
          activeSection = null;
        }
        activeSection = { title: joined, page: pi + 1, headerRows: [], dataRows: [] };
        continue;
      }

      if (/^Total\b/i.test(joined) && r.cells.length <= 3) {
        if (activeSection) {
          const numCell = r.cells.find((c) => /^\d+$/.test(c.text.trim()));
          activeSection.reportedTotal = numCell ? parseInt(numCell.text.trim(), 10) : null;
          const finalizedPreview = finalizePdfTableSection(activeSection, lastKnownHeaders);
          if (finalizedPreview) lastKnownHeaders = finalizedPreview.headers;
          rawSections.push(activeSection);
          activeSection = null;
        }
        continue;
      }

      if (isLikelyHeaderRow(r.cells)) {
        if (activeSection && activeSection.dataRows.length > 0) {
          const finalizedPreview = finalizePdfTableSection(activeSection, lastKnownHeaders);
          if (finalizedPreview) lastKnownHeaders = finalizedPreview.headers;
          rawSections.push(activeSection);
          activeSection = null;
        }
        if (!activeSection) activeSection = { page: pi + 1, headerRows: [], dataRows: [] };
        activeSection.headerRows.push(r);
        continue;
      }

      if (!activeSection) activeSection = { page: pi + 1, headerRows: [], dataRows: [] };
      activeSection.dataRows.push(r);
    }
  }

  if (activeSection && (activeSection.dataRows.length > 0 || activeSection.headerRows.length > 0)) {
    rawSections.push(activeSection);
  }

  const tables: PdfTableSection[] = [];
  let runningHeaders: string[] | undefined;
  for (const rs of rawSections) {
    const finalized = finalizePdfTableSection(rs, runningHeaders);
    if (finalized) {
      runningHeaders = finalized.headers;
      tables.push(finalized);
    }
  }

  const isScanned = hasImages && extractedTextLength < 40;
  const renderedPageImages: string[] = [];

  if (isScanned && options?.renderScannedPages !== false) {
    const baseOut = options?.ctx?.workspacePath ? options.ctx.workspacePath : path.dirname(target);
    const outDir = path.join(baseOut, "pdf-pages");
    const safeStem = path.basename(target, path.extname(target)).replace(/[^a-zA-Z0-9._-]+/g, "_");

    // 1. Direct lossless extraction of embedded JPEG (/DCTDecode) XObjects (fastest, crisp native scan resolution)
    try {
      const scanLimit = Math.min(pdfPages.length, 10);
      let imgSeq = 0;
      for (let pi = 0; pi < scanLimit; pi++) {
        const res = pdfPages[pi]!.node.Resources();
        const xobj = res?.lookup(pdfLib.PDFName.of("XObject"), pdfLib.PDFDict);
        if (!xobj) continue;
        for (const [, ref] of xobj.entries()) {
          const obj = doc.context.lookup(ref);
          if (!(obj instanceof pdfLib.PDFRawStream)) continue;
          const subtype = obj.dict.get(pdfLib.PDFName.of("Subtype"))?.toString();
          const filterStr = obj.dict.get(pdfLib.PDFName.of("Filter"))?.toString() ?? "";
          if (
            subtype === "/Image" &&
            filterStr.includes("DCTDecode") &&
            obj.contents.length > 64 &&
            obj.contents[0] === 0xff &&
            obj.contents[1] === 0xd8
          ) {
            await fsp.mkdir(outDir, { recursive: true });
            imgSeq++;
            const imgPath = path.join(outDir, `${safeStem}_page_${pi + 1}_${imgSeq}.jpg`);
            await fsp.writeFile(imgPath, Buffer.from(obj.contents));
            renderedPageImages.push(imgPath);
          }
        }
      }
    } catch {
      // Ignore malformed XObjects and try Chromium fallback below
    }

    // 2. Fallback: Capture page preview JPEG via bundled Chromium if no direct JPEG streams were found
    if (renderedPageImages.length === 0) {
      let browser: { stop: () => Promise<void>; start: () => Promise<void>; createTab: (o: { url: string; agentId?: string }) => Promise<{ id: string }>; screenshot: (tabId: string) => Promise<{ dataUrl?: string }> } | null = null;
      const tmpProfile = path.join(os.tmpdir(), `oc-pdf-ocr-${Date.now()}`);
      try {
        const { CdpBrowserRuntime } = await import("./browser/cdp");
        const cdp = new CdpBrowserRuntime({ profileDir: tmpProfile, screencast: false });
        browser = cdp;
        await cdp.start();
        await fsp.mkdir(outDir, { recursive: true });
        const b64Pdf = bytes.toString("base64");
        const tab = await cdp.createTab({ url: `data:application/pdf;base64,${b64Pdf}`, agentId: "office_pdf_ocr" });
        await new Promise((r) => setTimeout(r, 1200));
        const snap = await cdp.screenshot(tab.id);
        const b64Img = snap?.dataUrl?.replace(/^data:image\/[^;]+;base64,/, "") ?? "";
        if (b64Img) {
          const imgPath = path.join(outDir, `${safeStem}_preview.jpg`);
          await fsp.writeFile(imgPath, Buffer.from(b64Img, "base64"));
          renderedPageImages.push(imgPath);
        }
      } catch {
        // Chromium unavailable or PDF plugin disabled in sandbox — return isScanned metadata cleanly
      } finally {
        if (browser) await browser.stop().catch(() => undefined);
        await fsp.rm(tmpProfile, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }

  return {
    path: target,
    pageCount: pdfPages.length,
    isScanned,
    hasImages,
    extractedTextLength,
    pages,
    tables,
    renderedPageImages,
  };
}

function normMatchText(s: string): string {
  return s
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function levenshteinDist(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[m]![n]!;
}

function normalizeHeaderLookup(h: string): string {
  return h.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
}

function findColumnIndexByName(headers: string[], wanted: string): number {
  const target = normalizeHeaderLookup(wanted);
  let idx = headers.findIndex((h) => normalizeHeaderLookup(h) === target);
  if (idx >= 0) return idx;
  idx = headers.findIndex((h) => {
    const nh = normalizeHeaderLookup(h);
    return nh.includes(target) || target.includes(nh);
  });
  return idx;
}

async function loadDocumentTables(filePath: string, ctx?: OfficeTargetContext): Promise<PdfTableSection[]> {
  const target = resolveOfficeTargetPath(filePath, ctx);
  const ext = path.extname(target).toLowerCase();
  if (ext === ".pdf") {
    const parsed = await readPdfFile(target, { renderScannedPages: false, ctx });
    return parsed.tables;
  }
  if (ext === ".xlsx" || ext === ".xls") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(target);
    const out: PdfTableSection[] = [];
    for (const ws of wb.worksheets) {
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = Array.isArray(row.values) ? row.values.slice(1).map((v) => String(v ?? "").trim()) : [];
        if (vals.some(Boolean)) rows.push(vals);
      });
      if (rows.length === 0) continue;
      out.push({
        title: ws.name,
        page: 1,
        headers: rows[0]!,
        rows: rows.slice(1).map((cells) => ({ cells })),
      });
    }
    return out;
  }
  // CSV / TSV fallback
  const raw = await fsp.readFile(target, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const delim = lines[0]!.includes("\t") ? "\t" : ",";
  const splitLine = (l: string) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ""));
  return [
    {
      page: 1,
      headers: splitLine(lines[0]!),
      rows: lines.slice(1).map((l) => ({ cells: splitLine(l) })),
    },
  ];
}

export interface ReconcileTablesInput {
  sourceFilePath: string;
  targetFilePath: string;
  outputXlsxPath: string;
  keyColumns?: string[];
  nameColumn?: string;
  insertColumns: string[];
  insertAfterColumn?: string;
  fuzzyNameMaxDistance?: number;
  targetSheetName?: string;
  ctx?: OfficeTargetContext;
}

export interface ReconcileDiscrepancy {
  section?: string;
  targetKey: string;
  targetName: string;
  matchedSourceKey?: string;
  matchedSourceName?: string;
  matchType: string;
  note: string;
}

export async function reconcileDocumentTables(input: ReconcileTablesInput): Promise<{
  path: string;
  bytes: number;
  tablesCount: number;
  sourceRowCount: number;
  targetRowCount: number;
  exactKeyMatches: number;
  fallbackNameMatches: number;
  unmatchedCount: number;
  discrepancies: ReconcileDiscrepancy[];
}> {
  const sourceTables = await loadDocumentTables(input.sourceFilePath, input.ctx);
  const targetTables = await loadDocumentTables(input.targetFilePath, input.ctx);

  const sourceHeaders = sourceTables[0]?.headers ?? [];
  const sourceAllRows = sourceTables.flatMap((t) =>
    t.rows.map((r) => ({ headers: t.headers, cells: r.cells })),
  );

  const primaryKeyCol = input.keyColumns?.[0] ?? "SE NUMBER";
  const nameColName = input.nameColumn ?? "Name";
  const insertAfter = input.insertAfterColumn ?? nameColName;
  const maxFuzzy = input.fuzzyNameMaxDistance ?? 3;

  let exactKeyMatches = 0;
  let fallbackNameMatches = 0;
  let unmatchedCount = 0;
  let targetRowCount = 0;
  const discrepancies: ReconcileDiscrepancy[] = [];

  const sections: ExcelSectionSpec[] = targetTables.map((t) => {
    const targetHeaders = [...t.headers];
    const afterIdx = findColumnIndexByName(targetHeaders, insertAfter);
    const insertAt = afterIdx >= 0 ? afterIdx + 1 : Math.min(2, targetHeaders.length);

    // Avoid duplicating columns if already present
    const colsToInsert = input.insertColumns.filter((col) => findColumnIndexByName(targetHeaders, col) < 0);
    const outHeaders = [
      ...targetHeaders.slice(0, insertAt),
      ...colsToInsert,
      ...targetHeaders.slice(insertAt),
      "Match Audit",
    ];

    const tKeyIdx = findColumnIndexByName(targetHeaders, primaryKeyCol);
    const tNameIdx = findColumnIndexByName(targetHeaders, nameColName);

    const outRows: ExcelCellInput[][] = [];
    const highlights: (OfficeHighlightTone | null)[] = [];

    for (const r of t.rows) {
      targetRowCount++;
      const tKeyVal = tKeyIdx >= 0 ? (r.cells[tKeyIdx] ?? "").trim().toUpperCase() : "";
      const tNameVal = tNameIdx >= 0 ? (r.cells[tNameIdx] ?? "").trim() : "";
      const tNameNorm = normMatchText(tNameVal);

      // Build source candidates
      const candidatesForKey = tKeyVal
        ? sourceAllRows.filter((sr) => {
            const sKeyIdx = findColumnIndexByName(sr.headers, primaryKeyCol);
            return sKeyIdx >= 0 && (sr.cells[sKeyIdx] ?? "").trim().toUpperCase() === tKeyVal;
          })
        : [];

      let matchedRow: { headers: string[]; cells: string[] } | null = null;
      let matchType = "UNMATCHED";

      if (candidatesForKey.length === 1) {
        matchedRow = candidatesForKey[0]!;
        matchType = "KEY_EXACT";
        exactKeyMatches++;
        const sNameIdx = findColumnIndexByName(matchedRow.headers, nameColName);
        const sNameVal = sNameIdx >= 0 ? (matchedRow.cells[sNameIdx] ?? "").trim() : "";
        const sNameNorm = normMatchText(sNameVal);
        if (tNameNorm && sNameNorm && tNameNorm !== sNameNorm) {
          const dist = levenshteinDist(tNameNorm, sNameNorm);
          discrepancies.push({
            section: t.title,
            targetKey: tKeyVal,
            targetName: tNameVal,
            matchedSourceKey: tKeyVal,
            matchedSourceName: sNameVal,
            matchType,
            note: `Name spelling/truncation variance on exact ${primaryKeyCol} match (dist=${dist})`,
          });
        }
      } else if (candidatesForKey.length > 1) {
        matchedRow =
          candidatesForKey
            .slice()
            .sort((a, b) => {
              const aIdx = findColumnIndexByName(a.headers, nameColName);
              const bIdx = findColumnIndexByName(b.headers, nameColName);
              return (
                levenshteinDist(tNameNorm, normMatchText(aIdx >= 0 ? a.cells[aIdx] ?? "" : "")) -
                levenshteinDist(tNameNorm, normMatchText(bIdx >= 0 ? b.cells[bIdx] ?? "" : ""))
              );
            })[0] ?? null;
        matchType = "KEY_DISAMBIGUATED";
        exactKeyMatches++;
      } else if (tNameNorm) {
        const exactNameMatch = sourceAllRows.find((sr) => {
          const sNameIdx = findColumnIndexByName(sr.headers, nameColName);
          return sNameIdx >= 0 && normMatchText(sr.cells[sNameIdx] ?? "") === tNameNorm;
        });
        if (exactNameMatch) {
          matchedRow = exactNameMatch;
          matchType = "NAME_EXACT_KEY_MISMATCH";
          fallbackNameMatches++;
          const sKeyIdx = findColumnIndexByName(matchedRow.headers, primaryKeyCol);
          const sNameIdx = findColumnIndexByName(matchedRow.headers, nameColName);
          const sKeyVal = sKeyIdx >= 0 ? matchedRow.cells[sKeyIdx] ?? "" : "";
          const sNameVal = sNameIdx >= 0 ? matchedRow.cells[sNameIdx] ?? "" : "";
          discrepancies.push({
            section: t.title,
            targetKey: tKeyVal,
            targetName: tNameVal,
            matchedSourceKey: sKeyVal,
            matchedSourceName: sNameVal,
            matchType,
            note: `${primaryKeyCol} mismatch (${tKeyVal} vs source ${sKeyVal}); matched by exact ${nameColName}`,
          });
        } else {
          let best: { headers: string[]; cells: string[] } | null = null;
          let bestDist = Infinity;
          for (const sr of sourceAllRows) {
            const sNameIdx = findColumnIndexByName(sr.headers, nameColName);
            const sNameNorm = sNameIdx >= 0 ? normMatchText(sr.cells[sNameIdx] ?? "") : "";
            if (!sNameNorm) continue;
            const d = levenshteinDist(tNameNorm, sNameNorm);
            if (d < bestDist) {
              bestDist = d;
              best = sr;
            }
          }
          if (best && bestDist <= maxFuzzy) {
            matchedRow = best;
            matchType = "NAME_FUZZY";
            fallbackNameMatches++;
            const sKeyIdx = findColumnIndexByName(matchedRow.headers, primaryKeyCol);
            const sNameIdx = findColumnIndexByName(matchedRow.headers, nameColName);
            discrepancies.push({
              section: t.title,
              targetKey: tKeyVal,
              targetName: tNameVal,
              matchedSourceKey: sKeyIdx >= 0 ? matchedRow.cells[sKeyIdx] ?? "" : "",
              matchedSourceName: sNameIdx >= 0 ? matchedRow.cells[sNameIdx] ?? "" : "",
              matchType,
              note: `Fuzzy name match (dist=${bestDist}) + key variance`,
            });
          }
        }
      }

      const insertedValues: string[] = colsToInsert.map((wantedCol) => {
        if (!matchedRow) return "";
        const sColIdx = findColumnIndexByName(matchedRow.headers, wantedCol);
        return sColIdx >= 0 ? (matchedRow.cells[sColIdx] ?? "").trim() : "";
      });

      let auditLabel = matchType;
      if (matchedRow) {
        const sKeyIdx = findColumnIndexByName(matchedRow.headers, primaryKeyCol);
        const sKeyVal = sKeyIdx >= 0 ? (matchedRow.cells[sKeyIdx] ?? "").trim() : "";
        auditLabel = matchType === "KEY_EXACT" ? "Matched" : `${matchType} (${sKeyVal})`;
      } else {
        unmatchedCount++;
        discrepancies.push({
          section: t.title,
          targetKey: tKeyVal,
          targetName: tNameVal,
          matchType: "UNMATCHED",
          note: "No match found in source file",
        });
      }

      const paddedOrig = Array.from({ length: targetHeaders.length }, (_, idx) => r.cells[idx] ?? "");
      outRows.push([
        ...paddedOrig.slice(0, insertAt),
        ...insertedValues,
        ...paddedOrig.slice(insertAt),
        auditLabel,
      ]);
      highlights.push(r.highlight ?? null);
    }

    return {
      title: t.title,
      headers: outHeaders,
      rows: outRows,
      rowHighlights: highlights,
      totalRow: {
        label: "Total",
        countColumnIndex: Math.max(0, outHeaders.length - 3),
        note: t.reportedTotal !== undefined && t.reportedTotal !== null ? `Source Total: ${t.reportedTotal}` : undefined,
      },
    };
  });

  const sheets: ExcelSheetSpec[] = [
    {
      name: input.targetSheetName || "Reconciled Tables",
      sections,
    },
    {
      name: "Source Reference",
      headers: sourceHeaders.length > 0 ? sourceHeaders : ["Row"],
      rows: sourceAllRows.map((sr) => sr.cells),
    },
    {
      name: "Audit & Discrepancies",
      headers: ["Section", "Target Key", "Target Name", "Matched Key", "Matched Name", "Match Type", "Note"],
      rows: discrepancies.map((d) => [
        d.section ?? "",
        d.targetKey,
        d.targetName,
        d.matchedSourceKey ?? "",
        d.matchedSourceName ?? "",
        d.matchType,
        d.note,
      ]),
    },
  ];

  const written = await createXlsxFile({ filePath: input.outputXlsxPath, sheets, ctx: input.ctx });
  return {
    path: written.path,
    bytes: written.bytes,
    tablesCount: targetTables.length,
    sourceRowCount: sourceAllRows.length,
    targetRowCount,
    exactKeyMatches,
    fallbackNameMatches,
    unmatchedCount,
    discrepancies,
  };
}

/**
 * Produces a concise structured summary of attached PDF / Excel / Word files so
 * non-CLI HTTP LLMs (or initial prompts) immediately see exact headers, tables, and rows.
 */
export async function buildDocumentContextDigest(
  filePaths: string[],
  ctx?: OfficeTargetContext,
): Promise<{ digest: string; summaries: string[] }> {
  const chunks: string[] = [];
  const summaries: string[] = [];
  for (const rawPath of filePaths.slice(0, 4)) {
    try {
      const target = resolveOfficeTargetPath(rawPath, ctx);
      const ext = path.extname(target).toLowerCase();
      if (ext === ".pdf") {
        const pdf = await readPdfFile(target, { maxPages: 6, renderScannedPages: false, ctx });
        const tableDesc =
          pdf.tables.length > 0
            ? pdf.tables
                .slice(0, 5)
                .map((t, idx) => {
                  const sample = t.rows
                    .slice(0, 4)
                    .map((r) => `    - ${r.cells.join(" | ")}`)
                    .join("\n");
                  return `  Table ${idx + 1}${t.title ? ` (${t.title})` : ""}: [${t.headers.join(" | ")}] (${t.rows.length} rows)\n${sample}`;
                })
                .join("\n")
            : `  Raw Text Preview:\n${pdf.pages.map((p) => p.text).join("\n").slice(0, 900)}`;
        const summary = `${path.basename(target)}: PDF (${pdf.pageCount} pages, ${pdf.tables.length} tables, isScanned=${pdf.isScanned})`;
        summaries.push(summary);
        chunks.push(`### File: ${path.basename(target)} (${target})\n${summary}\n${tableDesc}`);
      } else if (ext === ".xlsx" || ext === ".xls") {
        const xlsx = await readXlsxFile(target, ctx);
        const sheetDesc = xlsx.sheets
          .slice(0, 4)
          .map((s) => `  Sheet "${s.name}" (${s.rowCount} rows): ${JSON.stringify(s.previewRows.slice(0, 4))}`)
          .join("\n");
        const summary = `${path.basename(target)}: Excel (${xlsx.sheets.length} sheets)`;
        summaries.push(summary);
        chunks.push(`### File: ${path.basename(target)} (${target})\n${summary}\n${sheetDesc}`);
      } else if (ext === ".docx") {
        const doc = await readDocxFile(target, ctx);
        const summary = `${path.basename(target)}: Word (${doc.wordCount} words)`;
        summaries.push(summary);
        chunks.push(`### File: ${path.basename(target)} (${target})\n${summary}\n${doc.text.slice(0, 900)}`);
      }
    } catch {
      // Ignore files outside local safety roots or unsupported binaries
    }
  }
  return {
    digest: chunks.length > 0 ? `[OPENCREW DOCUMENT PRE-INSPECTION DIGEST]\n${chunks.join("\n\n")}` : "",
    summaries,
  };
}
