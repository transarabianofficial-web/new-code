import type { Skill } from "./domain";

export type SkillLearningSourceKind = "local-video" | "youtube" | "live-demo";
export type SkillLearningEvidenceKind = "frame" | "caption" | "transcript" | "note";
export type SkillLearningVisionMode = "local-oss" | "cloud-roboflow" | "none";

/** Compact, reviewable evidence retained with a skill; raw screen/video media is never persisted. */
export interface SkillLearningEvidence {
  kind: SkillLearningEvidenceKind;
  timestampSeconds?: number;
  text: string;
}

export interface SkillLearningProvenance {
  source: SkillLearningSourceKind;
  title?: string;
  sourceName?: string;
  sourceUrl?: string;
  channelName?: string;
  channelId?: string;
  channelUrl?: string;
  durationSeconds?: number;
  analyzedAt: string;
  capturedFrameCount: number;
  analyzedFrameCount: number;
  transcriptSource?: "youtube-captions" | "uploaded-captions" | "pasted-transcript" | "browser-speech" | "mixed";
  evidence: SkillLearningEvidence[];
  limitations: string[];
}

/** One explicitly sampled still; frames are held in memory and sent only for the requested analysis. */
export interface SkillLearningFrame {
  dataUrl: string;
  timestampSeconds: number;
  capturedAt?: string;
}

export interface SkillLearningCue {
  timestampSeconds?: number;
  text: string;
}

export interface SkillLearningNote extends SkillLearningCue {}

export interface SkillLearnRequest {
  type: "skill.learn";
  goal: string;
  targetApps?: string[];
  agentId: string;
  visionMode: SkillLearningVisionMode;
  source: {
    kind: SkillLearningSourceKind;
    title?: string;
    sourceName?: string;
    url?: string;
    expectedChannel?: string;
    durationSeconds?: number;
    capturedFrameCount?: number;
    startedAt?: string;
    endedAt?: string;
  };
  frames: SkillLearningFrame[];
  captions?: SkillLearningCue[];
  transcript?: string;
  transcriptSource?: "uploaded-captions" | "pasted-transcript" | "browser-speech" | "mixed";
  notes?: SkillLearningNote[];
}

/** A generated skill is only a proposal until a person reviews and saves it. */
export interface SkillDraft {
  skill: Skill;
  similarSkills: Array<Pick<Skill, "id" | "name" | "description">>;
}

const STOP_WORDS = new Set([
  "and",
  "for",
  "from",
  "into",
  "the",
  "then",
  "this",
  "that",
  "their",
  "with",
  "your",
  "you",
  "use",
  "using",
  "skill",
  "workflow",
  "task",
]);

function terms(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
  );
}

function diceSimilarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

export function normalizedSkillName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function sameSkillName(left: string, right: string): boolean {
  const normalizedLeft = normalizedSkillName(left);
  return normalizedLeft.length > 0 && normalizedLeft === normalizedSkillName(right);
}

/**
 * Return likely duplicate skills for a generated proposal. The matching is deliberately
 * advisory: exact names are handled separately by the review UI, while broader matches
 * prompt a human comparison before the draft can be saved.
 */
export function findSimilarSkills(candidate: Skill, existing: Skill[], limit = 4): Skill[] {
  if (limit <= 0) return [];
  const candidateName = terms(candidate.name);
  const candidateBody = terms(`${candidate.description} ${(candidate.tags ?? []).join(" ")}`);
  const candidateAll = new Set([...candidateName, ...candidateBody]);

  return existing
    .map((skill) => {
      if (sameSkillName(candidate.name, skill.name)) return { skill, score: 1 };
      const nameScore = diceSimilarity(candidateName, terms(skill.name));
      const bodyScore = diceSimilarity(candidateBody, terms(`${skill.description} ${(skill.tags ?? []).join(" ")}`));
      const allScore = diceSimilarity(candidateAll, terms(`${skill.name} ${skill.description} ${(skill.tags ?? []).join(" ")}`));
      const score = nameScore * 0.55 + bodyScore * 0.2 + allScore * 0.25;
      return { skill, score };
    })
    .filter(({ score }) => score >= 0.32)
    .sort((left, right) => right.score - left.score || left.skill.name.localeCompare(right.skill.name))
    .slice(0, limit)
    .map(({ skill }) => skill);
}
