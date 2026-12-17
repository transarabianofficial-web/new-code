import { createHash } from "node:crypto";

export const EVIDENCE_MCP_ID = "mcp_evidence_tools";
export interface EvidenceSource { id: string; text: string }
export interface EvidenceHit { sourceId: string; sha256: string; line: number; column: number; quote: string; matchedTerms: string[] }

/** Search caller-selected text only. Quotes are exact source lines, not verified claims. */
export function findSourceEvidence(query: string, sources: EvidenceSource[], limit = 6): EvidenceHit[] {
  if (typeof query !== "string" || query.length < 1 || query.length > 500) throw new Error("Query must be 1-500 characters");
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 20) throw new Error("Supply 1-20 sources");
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error("Limit must be 1-20");
  const terms = [...new Set((query.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? []).filter((x) => !["the", "and", "for", "with", "from", "that", "this"].includes(x)))].slice(0, 24);
  const seen = new Set<string>();
  const hits: EvidenceHit[] = [];
  for (const source of sources) {
    if (typeof source?.id !== "string" || !source.id.trim() || source.id.length > 120 || seen.has(source.id)) throw new Error("Source IDs must be unique, nonempty strings up to 120 characters");
    if (typeof source.text !== "string" || source.text.length > 20_000) throw new Error("Source text must be at most 20000 characters");
    seen.add(source.id);
    const sha256 = createHash("sha256").update(source.text, "utf8").digest("hex");
    source.text.split(/\r?\n/).forEach((line, index) => {
      for (let start = 0; start < line.length; start += 900) {
        const quote = line.slice(start, start + 1000);
        const lower = quote.toLowerCase();
        const matchedTerms = terms.filter((term) => lower.includes(term));
        if (matchedTerms.length) hits.push({ sourceId: source.id, sha256, line: index + 1, column: start + 1, quote, matchedTerms });
      }
    });
  }
  return hits.sort((a, b) => b.matchedTerms.length - a.matchedTerms.length || a.sourceId.localeCompare(b.sourceId) || a.line - b.line).slice(0, limit);
}

export interface BenchmarkCase { id: string; required: string[]; forbidden?: string[] }
export interface BenchmarkSubmission { system: string; answers: { caseId: string; text: string }[] }
/** Deterministic literal checks against supplied outputs, not an autonomous agent benchmark. */
export function compareBenchmarkOutputs(cases: BenchmarkCase[], submissions: BenchmarkSubmission[]) {
  if (!Array.isArray(cases) || cases.length < 1 || cases.length > 100) throw new Error("Supply 1-100 cases");
  if (!Array.isArray(submissions) || submissions.length < 1 || submissions.length > 20) throw new Error("Supply 1-20 submissions");
  const ids = new Set<string>();
  for (const c of cases) {
    if (typeof c?.id !== "string" || !c.id.trim() || c.id.length > 120 || ids.has(c.id)) throw new Error("Case IDs must be unique nonempty strings");
    ids.add(c.id);
    if (!Array.isArray(c.required) || !c.required.length || c.required.length > 30 || !c.required.every((s) => typeof s === "string" && s.trim().length > 0 && s.length <= 500) || (c.forbidden !== undefined && (!Array.isArray(c.forbidden) || c.forbidden.length > 30 || !c.forbidden.every((s) => typeof s === "string" && s.trim().length > 0 && s.length <= 500)))) throw new Error("Each case needs 1-30 nonempty required strings and up to 30 forbidden strings");
  }
  const systems = new Set<string>();
  return submissions.map((submission) => {
    if (typeof submission?.system !== "string" || !submission.system.trim() || submission.system.length > 120 || systems.has(submission.system)) throw new Error("System names must be unique nonempty strings");
    systems.add(submission.system);
    if (!Array.isArray(submission.answers) || submission.answers.length > cases.length) throw new Error("Invalid answers");
    const answers = new Map<string, string>();
    for (const answer of submission.answers) {
      if (!ids.has(answer.caseId) || answers.has(answer.caseId) || typeof answer.text !== "string" || answer.text.length > 100_000) throw new Error("Unknown, duplicate or invalid answer");
      answers.set(answer.caseId, answer.text);
    }
    const results = cases.map((c) => {
      const answer = answers.get(c.id);
      const text = answer?.toLowerCase() ?? "";
      const missing = c.required.filter((s) => !text.includes(s.toLowerCase()));
      const forbidden = (c.forbidden ?? []).filter((s) => text.includes(s.toLowerCase()));
      return { caseId: c.id, submitted: answer !== undefined, passed: answer !== undefined && missing.length === 0 && forbidden.length === 0, missing, forbidden };
    });
    const passed = results.filter((r) => r.passed).length;
    return { system: submission.system, passed, total: cases.length, passRate: passed / cases.length, results };
  });
}
