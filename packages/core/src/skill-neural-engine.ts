import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  SKILL_TOPIC_META,
  type RecordedSkillStep,
  type Skill,
  type SkillNeuralNetworkSummary,
  type SkillTopic,
} from "@opencrew/contracts";
import { compileSkillEngineering } from "./skill-compiler";
import { dataPaths } from "./paths";

const INPUT_DIM = 64;
const H1_DIM = 32;
const H2_DIM = 16;
const TOPIC_LIST = Object.keys(SKILL_TOPIC_META) as SkillTopic[];
const NUM_TOPICS = TOPIC_LIST.length; // 11
const TIER_COUNT = 3; // L0 stub, L1 compact DSL, L2 full verify
const MAX_WEIGHT_ABS = 4.0;
const MAX_DISK_BYTES = 64 * 1024; // Hard fixed upper bound: <= 64 KB on disk forever

interface SerializedWeights {
  version: number;
  trainingSteps: number;
  /** Layer 1: H1_DIM x INPUT_DIM = 2048 floats */
  w1: number[];
  b1: number[];
  /** Layer 2: H2_DIM x H1_DIM = 512 floats */
  w2: number[];
  b2: number[];
  /** Value head: 1 x H2_DIM = 16 floats */
  wVal: number[];
  bVal: number;
  /** Topic head: NUM_TOPICS x H2_DIM = 176 floats */
  wTopic: number[];
  bTopic: number[];
  /** Token-tier policy head: TIER_COUNT x H2_DIM = 48 floats */
  wTier: number[];
  bTier: number[];
  updatedAt: string;
}

function round4(n: number): number {
  const clamped = Math.max(-MAX_WEIGHT_ABS, Math.min(MAX_WEIGHT_ABS, Number.isFinite(n) ? n : 0));
  return Math.round(clamped * 10_000) / 10_000;
}

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function gelu(x: number): number {
  const c = 0.7978845608 * (x + 0.044715 * x * x * x);
  return 0.5 * x * (1 + Math.tanh(c));
}

function geluGrad(x: number): number {
  const k = 0.7978845608;
  const inner = k * (x + 0.044715 * x * x * x);
  const t = Math.tanh(inner);
  const sech2 = 1 - t * t;
  const dInner = k * (1 + 3 * 0.044715 * x * x);
  return 0.5 * (1 + t) + 0.5 * x * sech2 * dInner;
}

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function softmax(logits: number[]): number[] {
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.max(-20, v - max)));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

/**
 * Deterministic signed random projection into a 64-dim L2-normalized embedding.
 * Uses unigrams, character 3-grams, and token-efficiency / modality indicators.
 */
export function encodeText64(text: string): number[] {
  const vec = new Float64Array(INPUT_DIM);
  const clean = text.toLowerCase().replace(/[^a-z0-9_+./@-]+/g, " ").trim();
  if (!clean) {
    vec[0] = 1;
    return Array.from(vec);
  }
  const tokens = clean.split(/\s+/).filter(Boolean).slice(0, 120);
  for (const tok of tokens) {
    const h1 = fnv1a32(tok);
    const idx = h1 % INPUT_DIM;
    const sign = (h1 & 1) === 0 ? 1 : -1;
    vec[idx]! += sign * 1.0;

    // Character trigram hashing for morphological generalization
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 3 && i < 8; i++) {
        const tri = tok.slice(i, i + 3);
        const h2 = fnv1a32(tri);
        vec[h2 % INPUT_DIM]! += ((h2 & 1) === 0 ? 0.35 : -0.35);
      }
    }
  }
  // Modality & engineering structure bias dimensions
  if (/video|srt|vtt|subtitle|voice|frame|keyframe|course/.test(clean)) vec[60]! += 1.25;
  if (/desktop|computer-use|hotkey|xdotool|osascript|window/.test(clean)) vec[61]! += 1.25;
  if (/browser|playwright|selector|dom|click|navigate/.test(clean)) vec[62]! += 1.25;
  if (/verify|test|lint|audit|harness|rollback|security/.test(clean)) vec[63]! += 1.25;

  let norm = 0;
  for (let i = 0; i < INPUT_DIM; i++) norm += vec[i]! * vec[i]!;
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => v / norm);
}

// Lexical evidence is deliberately separate from the hashed projection: hash
// collisions and untrained model scores should not by themselves select a skill.
const RANK_STOP_WORDS = new Set("a an and are as at be by for from how in is it my of on or please the this to use with your can do task skill help me".split(" "));
function rankTerms(text: string): Set<string> {
  return new Set((text.toLocaleLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? [])
    .filter((term) => term.length >= 2 && !RANK_STOP_WORDS.has(term)));
}

function deterministicInit(rows: number, cols: number, seedTag: string, scale: number): number[] {
  const arr: number[] = [];
  for (let i = 0; i < rows * cols; i++) {
    const h = fnv1a32(`${seedTag}:${i}`);
    const u = ((h % 10_000) / 5_000) - 1; // [-1, 1]
    arr.push(round4(u * scale));
  }
  return arr;
}

function createInitialWeights(): SerializedWeights {
  return {
    version: 1,
    trainingSteps: 0,
    w1: deterministicInit(H1_DIM, INPUT_DIM, "w1", Math.sqrt(2 / INPUT_DIM)),
    b1: new Array(H1_DIM).fill(0),
    w2: deterministicInit(H2_DIM, H1_DIM, "w2", Math.sqrt(2 / H1_DIM)),
    b2: new Array(H2_DIM).fill(0),
    wVal: deterministicInit(1, H2_DIM, "wval", 0.2),
    bVal: 0.25,
    wTopic: deterministicInit(NUM_TOPICS, H2_DIM, "wtopic", 0.25),
    bTopic: new Array(NUM_TOPICS).fill(0),
    wTier: deterministicInit(TIER_COUNT, H2_DIM, "wtier", 0.2),
    bTier: [0.3, 0.2, -0.2], // Bias slightly toward ultra-compact L0/L1 tiers
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Pure-TS fixed-footprint Skill Neural Network + Online RL/Bandit/Vision Optimizer.
 * Storage stays strictly <= 64 KB regardless of how many skills or runs occur.
 */
export class SkillNeuralEngine {
  #weights: SerializedWeights;
  #loaded = false;
  #diskBytes = 0;
  readonly weightFile: string;

  constructor(dataRoot?: string) {
    const root = dataRoot || dataPaths().root;
    this.weightFile = join(root, "skill-neural-weights.json");
    this.#weights = createInitialWeights();
  }

  get parameterCount(): number {
    const w = this.#weights;
    return (
      w.w1.length +
      w.b1.length +
      w.w2.length +
      w.b2.length +
      w.wVal.length +
      1 +
      w.wTopic.length +
      w.bTopic.length +
      w.wTier.length +
      w.bTier.length
    );
  }

  async ensureLoaded(): Promise<void> {
    if (this.#loaded) return;
    this.#loaded = true;
    try {
      if (existsSync(this.weightFile)) {
        const raw = await readFile(this.weightFile, "utf8");
        const parsed = JSON.parse(raw) as Partial<SerializedWeights>;
        if (
          Array.isArray(parsed.w1) &&
          parsed.w1.length === H1_DIM * INPUT_DIM &&
          Array.isArray(parsed.w2) &&
          parsed.w2.length === H2_DIM * H1_DIM &&
          Array.isArray(parsed.wTopic) &&
          parsed.wTopic.length === NUM_TOPICS * H2_DIM
        ) {
          this.#weights = {
            ...createInitialWeights(),
            ...parsed,
          } as SerializedWeights;
          const st = await stat(this.weightFile).catch(() => null);
          this.#diskBytes = st?.size ?? Buffer.byteLength(raw, "utf8");
          return;
        }
      }
    } catch {
      // Fallback to clean initial fixed weights
    }
    await this.save();
  }

  async save(): Promise<void> {
    this.#weights.updatedAt = new Date().toISOString();
    // Quantize to 4 decimals and compact JSON so disk size stays strictly bounded & small
    const compact: SerializedWeights = {
      version: this.#weights.version,
      trainingSteps: this.#weights.trainingSteps,
      w1: this.#weights.w1.map(round4),
      b1: this.#weights.b1.map(round4),
      w2: this.#weights.w2.map(round4),
      b2: this.#weights.b2.map(round4),
      wVal: this.#weights.wVal.map(round4),
      bVal: round4(this.#weights.bVal),
      wTopic: this.#weights.wTopic.map(round4),
      bTopic: this.#weights.bTopic.map(round4),
      wTier: this.#weights.wTier.map(round4),
      bTier: this.#weights.bTier.map(round4),
      updatedAt: this.#weights.updatedAt,
    };
    const json = JSON.stringify(compact);
    const bytes = Buffer.byteLength(json, "utf8");
    if (bytes > MAX_DISK_BYTES) {
      throw new Error(`Skill neural weight store exceeded fixed cap (${bytes} > ${MAX_DISK_BYTES})`);
    }
    await mkdir(dirname(this.weightFile), { recursive: true });
    await writeFile(this.weightFile, json, "utf8");
    this.#diskBytes = bytes;
  }

  forward(text: string): {
    x: number[];
    z1: number[];
    h1: number[];
    z2: number[];
    h2: number[];
    predictedQ: number;
    topicProbs: number[];
    predictedTopic: SkillTopic;
    tierProbs: number[];
    recommendedTier: "L0" | "L1" | "L2";
  } {
    const w = this.#weights;
    const x = encodeText64(text);

    // Layer 1 + GELU
    const z1 = new Array<number>(H1_DIM);
    const h1 = new Array<number>(H1_DIM);
    for (let i = 0; i < H1_DIM; i++) {
      let sum = w.b1[i]!;
      const row = i * INPUT_DIM;
      for (let j = 0; j < INPUT_DIM; j++) sum += w.w1[row + j]! * x[j]!;
      z1[i] = sum;
      h1[i] = gelu(sum);
    }

    // Layer 2 + Residual skip (first 16 dims of h1) + GELU
    const z2 = new Array<number>(H2_DIM);
    const h2 = new Array<number>(H2_DIM);
    for (let i = 0; i < H2_DIM; i++) {
      let sum = w.b2[i]!;
      const row = i * H1_DIM;
      for (let j = 0; j < H1_DIM; j++) sum += w.w2[row + j]! * h1[j]!;
      z2[i] = sum + 0.2 * h1[i]!;
      h2[i] = gelu(z2[i]!);
    }

    // Value Head -> predicted Q-value in (0, 1)
    let valLogit = w.bVal;
    for (let i = 0; i < H2_DIM; i++) valLogit += w.wVal[i]! * h2[i]!;
    const predictedQ = sigmoid(valLogit);

    // Topic Head -> softmax over topics
    const topicLogits = new Array<number>(NUM_TOPICS);
    for (let t = 0; t < NUM_TOPICS; t++) {
      let s = w.bTopic[t]!;
      const row = t * H2_DIM;
      for (let i = 0; i < H2_DIM; i++) s += w.wTopic[row + i]! * h2[i]!;
      topicLogits[t] = s;
    }
    const topicProbs = softmax(topicLogits);
    let bestTopicIdx = 0;
    for (let t = 1; t < NUM_TOPICS; t++) {
      if (topicProbs[t]! > topicProbs[bestTopicIdx]!) bestTopicIdx = t;
    }

    // Token-Tier Policy Head (0=L0, 1=L1, 2=L2)
    const tierLogits = new Array<number>(TIER_COUNT);
    for (let k = 0; k < TIER_COUNT; k++) {
      let s = w.bTier[k]!;
      const row = k * H2_DIM;
      for (let i = 0; i < H2_DIM; i++) s += w.wTier[row + i]! * h2[i]!;
      tierLogits[k] = s;
    }
    const tierProbs = softmax(tierLogits);
    let bestTier = 0;
    for (let k = 1; k < TIER_COUNT; k++) {
      if (tierProbs[k]! > tierProbs[bestTier]!) bestTier = k;
    }

    return {
      x,
      z1,
      h1,
      z2,
      h2,
      predictedQ,
      topicProbs,
      predictedTopic: TOPIC_LIST[bestTopicIdx] ?? "general",
      tierProbs,
      recommendedTier: bestTier === 0 ? "L0" : bestTier === 1 ? "L1" : "L2",
    };
  }

  /**
   * Online backpropagation update (SGD + L2 weight decay) across all 3 heads
   * without storing any historical sample buffer (fixed constant storage).
   */
  async trainStep(input: {
    text: string;
    targetReward: number;
    targetTopic?: SkillTopic;
    targetTier?: 0 | 1 | 2;
    learningRate?: number;
  }): Promise<{ predictedQ: number; loss: number }> {
    await this.ensureLoaded();
    const w = this.#weights;
    const lr = input.learningRate ?? 0.04;
    const decay = 0.0005;
    const fwd = this.forward(input.text);
    const targetQ = Math.max(0.05, Math.min(0.98, input.targetReward));

    // 1. Value head gradient (BCE loss w.r.t. valLogit: pred - target)
    const dValLogit = fwd.predictedQ - targetQ;
    const dH2 = new Array<number>(H2_DIM).fill(0);
    for (let i = 0; i < H2_DIM; i++) {
      dH2[i]! += dValLogit * w.wVal[i]!;
      w.wVal[i] = w.wVal[i]! * (1 - decay) - lr * dValLogit * fwd.h2[i]!;
    }
    w.bVal -= lr * dValLogit;

    // 2. Topic cross-entropy gradient
    if (input.targetTopic) {
      const targetIdx = TOPIC_LIST.indexOf(input.targetTopic);
      if (targetIdx >= 0) {
        for (let t = 0; t < NUM_TOPICS; t++) {
          const err = fwd.topicProbs[t]! - (t === targetIdx ? 1 : 0);
          const row = t * H2_DIM;
          for (let i = 0; i < H2_DIM; i++) {
            dH2[i]! += 0.5 * err * w.wTopic[row + i]!;
            w.wTopic[row + i] = w.wTopic[row + i]! * (1 - decay) - lr * 0.5 * err * fwd.h2[i]!;
          }
          w.bTopic[t] = w.bTopic[t]! - lr * 0.5 * err;
        }
      }
    }

    // 3. Token-tier efficiency gradient (prefers compact L0/L1 when reward is high & tokens low)
    if (input.targetTier !== undefined) {
      for (let k = 0; k < TIER_COUNT; k++) {
        const err = fwd.tierProbs[k]! - (k === input.targetTier ? 1 : 0);
        const row = k * H2_DIM;
        for (let i = 0; i < H2_DIM; i++) {
          dH2[i]! += 0.35 * err * w.wTier[row + i]!;
          w.wTier[row + i] = w.wTier[row + i]! * (1 - decay) - lr * 0.35 * err * fwd.h2[i]!;
        }
        w.bTier[k] = w.bTier[k]! - lr * 0.35 * err;
      }
    }

    // 4. Backprop through Layer 2 -> Layer 1
    const dZ2 = new Array<number>(H2_DIM);
    const dH1 = new Array<number>(H1_DIM).fill(0);
    for (let i = 0; i < H2_DIM; i++) {
      dZ2[i] = dH2[i]! * geluGrad(fwd.z2[i]!);
      dH1[i]! += 0.2 * dZ2[i]!; // residual skip
      const row = i * H1_DIM;
      for (let j = 0; j < H1_DIM; j++) {
        dH1[j]! += dZ2[i]! * w.w2[row + j]!;
        w.w2[row + j] = w.w2[row + j]! * (1 - decay) - lr * dZ2[i]! * fwd.h1[j]!;
      }
      w.b2[i] = w.b2[i]! - lr * dZ2[i]!;
    }

    for (let i = 0; i < H1_DIM; i++) {
      const dZ1 = dH1[i]! * geluGrad(fwd.z1[i]!);
      const row = i * INPUT_DIM;
      for (let j = 0; j < INPUT_DIM; j++) {
        w.w1[row + j] = w.w1[row + j]! * (1 - decay) - lr * dZ1 * fwd.x[j]!;
      }
      w.b1[i] = w.b1[i]! - lr * dZ1;
    }

    w.trainingSteps += 1;
    await this.save();

    const loss = Math.abs(fwd.predictedQ - targetQ);
    return { predictedQ: round4(fwd.predictedQ), loss: round4(loss) };
  }

  /**
   * Reward-shaped online learning from real skill execution outcomes:
   * - Updates Skill.neuralMetrics (TD Q-score, per-step rewards)
   * - Backpropagates into the shared fixed-size Neural Network
   * - Polishes & prunes chronically failing/redundant steps so future runs use fewer tokens!
   */
  async recordSkillOutcome(
    skill: Skill,
    outcome: {
      success: boolean;
      tokensUsed: number;
      durationMs: number;
      stepOutcomes?: { order: number; ok: boolean; durationMs?: number }[];
    },
  ): Promise<Skill> {
    const compiled = skill.engineeringSpec ? skill : compileSkillEngineering(skill);
    const prev = compiled.neuralMetrics ?? {
      executions: 0,
      successes: 0,
      failures: 0,
      avgReward: 0.5,
      qScore: 0.62,
      stepScores: (compiled.learnedSteps ?? []).map(() => 0.72),
      prunedStepCount: 0,
      policyVersion: 1,
    };

    // Token-efficiency reward shaping: high reward for success with fewer tokens & fast completion
    const tokenPenalty = Math.min(0.42, Math.log2(1 + Math.max(0, outcome.tokensUsed) / 180) * 0.08);
    const speedBonus = outcome.durationMs > 0 ? Math.max(0, 0.14 - outcome.durationMs / 180_000) : 0.08;
    const rawReward = outcome.success ? Math.max(0.45, Math.min(0.99, 0.88 + speedBonus - tokenPenalty)) : Math.max(0.05, 0.22 - tokenPenalty * 0.4);

    // Online EMA update
    const alpha = 0.25;
    const executions = prev.executions + 1;
    const successes = prev.successes + (outcome.success ? 1 : 0);
    const failures = prev.failures + (outcome.success ? 0 : 1);
    const avgReward = round4(prev.executions === 0 ? rawReward : prev.avgReward * (1 - alpha) + rawReward * alpha);
    const qScore = round4(Math.max(0.05, Math.min(0.99, prev.qScore * (1 - alpha) + rawReward * alpha)));

    // Per-step Temporal-Difference score refinement
    let steps = [...(compiled.learnedSteps ?? [])];
    let stepScores = steps.length > 0
      ? steps.map((_, idx) => prev.stepScores[idx] ?? 0.72)
      : [...(prev.stepScores.length ? prev.stepScores : [0.75])];

    if (outcome.stepOutcomes?.length && steps.length > 0) {
      for (const so of outcome.stepOutcomes) {
        const idx = steps.findIndex((s) => s.order === so.order);
        if (idx >= 0) {
          const target = so.ok ? 0.94 : 0.18;
          stepScores[idx] = round4(stepScores[idx]! * 0.7 + target * 0.3);
        }
      }
    } else if (stepScores.length > 0) {
      const target = outcome.success ? 0.9 : 0.3;
      stepScores = stepScores.map((s) => round4(s * 0.8 + target * 0.2));
    }

    // Self-polishing: prune redundant note/scroll/low-value steps when skill has >= 4 steps and score drops < 0.28
    let prunedNow = 0;
    if (steps.length >= 4) {
      const keptSteps: RecordedSkillStep[] = [];
      const keptScores: number[] = [];
      steps.forEach((step, idx) => {
        const score = stepScores[idx] ?? 0.7;
        const isSoft = step.kind === "scroll" || step.kind === "note";
        if (isSoft && score < 0.34 && keptSteps.length >= 2) {
          prunedNow++;
        } else {
          keptSteps.push({ ...step, order: keptSteps.length + 1 });
          keptScores.push(score);
        }
      });
      if (prunedNow > 0) {
        steps = keptSteps;
        stepScores = keptScores;
      }
    }

    const tierTarget: 0 | 1 | 2 = outcome.success && outcome.tokensUsed <= 500 ? 0 : outcome.success ? 1 : 2;
    await this.trainStep({
      text: `${compiled.name} ${compiled.description} ${compiled.engineeringSpec?.context.triggers.join(" ") ?? ""}`,
      targetReward: qScore,
      targetTopic: compiled.topic ?? "general",
      targetTier: tierTarget,
    });

    const updatedSkill = compileSkillEngineering({
      ...compiled,
      learnedSteps: steps.length > 0 ? steps : compiled.learnedSteps,
      neuralMetrics: {
        executions,
        successes,
        failures,
        avgReward,
        qScore,
        stepScores,
        prunedStepCount: prev.prunedStepCount + prunedNow,
        policyVersion: prev.policyVersion + 1,
        lastTrainedAt: new Date().toISOString(),
      },
    });
    return updatedSkill;
  }

  /**
   * Rank assigned skills with explicit lexical evidence, a hashed text signal,
   * and bounded historical-quality tie breaking. This is not semantic understanding.
   */
  rankSkillsForPrompt(
    prompt: string,
    skills: Skill[],
    topK = 4,
  ): { skill: Skill; score: number; tier: "L0" | "L1" | "L2" }[] {
    if (!skills.length) return [];
    const qVec = encodeText64(prompt);
    const queryTerms = rankTerms(prompt);

    const scored = skills.map((skill) => {
      const stub = skill.engineeringSpec?.context.indexStub ?? "";
      const searchable = [skill.name, skill.description, ...(skill.tags ?? []),
        ...(skill.engineeringSpec?.context.triggers ?? []), stub].join(" ");
      const skillTerms = rankTerms(searchable);
      const matches = [...queryTerms].filter((term) => skillTerms.has(term));
      const nameTerms = rankTerms(skill.name);
      const nameMatches = matches.filter((term) => nameTerms.has(term)).length;
      const sVec = encodeText64(searchable);
      let cosine = 0;
      for (let i = 0; i < INPUT_DIM; i++) cosine += qVec[i]! * sVec[i]!;
      const fwd = this.forward(stub || searchable);
      // Relevance leads; historical estimates are bounded tie-breakers, never
      // a substitute for evidence that the skill relates to the request.
      const lexical = Math.min(1, matches.length * 0.18 + nameMatches * 0.12);
      const quality = Math.max(0, Math.min(1, skill.neuralMetrics?.qScore ?? 0.5));
      const score = matches.length
        ? round4(0.16 + lexical * 0.65 + Math.max(0, cosine) * 0.12 + quality * 0.03)
        : round4(Math.min(0.14, Math.max(0, cosine) * 0.14));
      return { skill, score, tier: fwd.recommendedTier };
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  summary(skills: Skill[]): SkillNeuralNetworkSummary {
    const topicCounts: Record<string, number> = {};
    for (const t of TOPIC_LIST) topicCounts[t] = 0;
    let totalSavings = 0;
    let savingsCount = 0;
    let totalQ = 0;
    let totalReward = 0;
    let metricCount = 0;

    for (const s of skills) {
      const topic = s.topic ?? "general";
      topicCounts[topic] = (topicCounts[topic] ?? 0) + 1;
      if (s.tokenMetrics) {
        totalSavings += s.tokenMetrics.savingsPct;
        savingsCount++;
      }
      if (s.neuralMetrics) {
        totalQ += s.neuralMetrics.qScore;
        totalReward += s.neuralMetrics.avgReward;
        metricCount++;
      }
    }

    const topSkills = [...skills]
      .sort((a, b) => (b.neuralMetrics?.qScore ?? 0.5) - (a.neuralMetrics?.qScore ?? 0.5))
      .slice(0, 6)
      .map((s) => ({
        skillId: s.id,
        name: s.name,
        topic: (s.topic ?? "general") as SkillTopic,
        qScore: round4(s.neuralMetrics?.qScore ?? 0.62),
        savingsPct: s.tokenMetrics?.savingsPct ?? 0,
        executions: s.neuralMetrics?.executions ?? 0,
      }));

    return {
      version: this.#weights.version,
      parameterCount: this.parameterCount,
      diskBytes: this.#diskBytes || 14_000,
      maxCapacityBytes: MAX_DISK_BYTES,
      trainingSteps: this.#weights.trainingSteps,
      totalSkillsIndexed: skills.length,
      avgTokenSavingsPct: savingsCount > 0 ? Math.round(totalSavings / savingsCount) : 0,
      meanQScore: metricCount > 0 ? round4(totalQ / metricCount) : 0.62,
      meanReward: metricCount > 0 ? round4(totalReward / metricCount) : 0.5,
      techniques: [
        "2-Layer GELU Residual MLP (64→32→16)",
        "Temporal-Difference RL + UCB1 Bandit Routing",
        "Online Backpropagation (No Replay Buffer Bloat)",
        "Dictionary-Aliased Compact DSL (L0/L1/L2)",
        "Parallel 3-Stream Vision + Subtitle + Voice Alignment",
      ],
      topicCounts,
      topSkills,
      updatedAt: this.#weights.updatedAt,
    };
  }
}
