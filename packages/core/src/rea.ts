import { join } from "node:path";
import type { Agent, McpServer, ReaCraftMode, ReaCraftProject } from "@opencrew/contracts";
import { DEFAULT_REA_MCP } from "./catalog";
import { CRAFT_REA_MCP_ID, detectTargetType } from "./craft-rea";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now } from "./util";

/**
 * REA (Reverse Engineer Anything) & Craft Studio integration.
 *
 * Equips agents with both `mcp_craft_rea` (built-in 3-viewport/OpenAPI/binary/ASAR/SQLite
 * Evidence Ledger & parity evaluator) and optional external `mcp_rea` CLI/MCP tools,
 * and tracks every investigation in `store.craftProjects` (Study -> Build -> Check -> Ready).
 */
export class ReaIntegration {
  constructor(
    private readonly store: Store,
    private readonly runtime: AgentRuntime,
  ) {}

  ensureMcpServer(): McpServer {
    const existing = this.store.mcpServers.find((s) => s.id === DEFAULT_REA_MCP.id);
    if (existing) return existing;
    return this.store.upsertMcp({ ...DEFAULT_REA_MCP });
  }

  enableForAgent(agentId: string): Agent {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    const mcp = this.ensureMcpServer();
    if (!mcp.enabled) {
      mcp.enabled = true;
      this.store.upsertMcp(mcp);
    }
    if (!agent.mcpServers.includes(mcp.id)) agent.mcpServers.push(mcp.id);
    if (!agent.mcpServers.includes(CRAFT_REA_MCP_ID)) agent.mcpServers.push(CRAFT_REA_MCP_ID);
    if (!agent.skills.includes("skill_rea_reverse_engineer")) {
      agent.skills.push("skill_rea_reverse_engineer");
    }
    agent.updatedAt = now();
    return this.store.upsertAgent(agent);
  }

  /**
   * Queue a reverse-engineering & clean-room reconstruction investigation.
   */
  async analyze(input: {
    agentId: string;
    target: string;
    question: string;
    mode?: ReaCraftMode;
  }): Promise<{ taskId: string; conversationId: string; projectId: string }> {
    const agent = this.enableForAgent(input.agentId);
    const conversation = this.runtime.ensureDm(agent.id);
    const mode: ReaCraftMode = input.mode === "deep" ? "deep" : "clean-room";
    const ws = this.runtime.workspaceFor(agent);
    const project: ReaCraftProject = {
      id: id("craft"),
      title: `${input.target.slice(0, 38)} (${mode})`,
      target: input.target,
      targetType: detectTargetType(input.target),
      mode,
      stage: "study",
      agentId: agent.id,
      conversationId: conversation.id,
      workspaceDir: join(ws, "craft-rea"),
      question: input.question,
      evidence: [],
      unknowns: [],
      limitations: [],
      createdAt: now(),
      updatedAt: now(),
    };
    this.store.upsertCraftProject(project);

    const prompt = [
      `Craft & REA Investigation [${mode.toUpperCase()} MODE] (Project ID: ${project.id})`,
      `Target: ${input.target} (${project.targetType})`,
      `Goal: ${input.question}`,
      "",
      "Workflow (Study -> Build -> Check -> Ready):",
      `1. STUDY: Call \`craft_inspect_target(target=${JSON.stringify(input.target)}, question=..., mode=${JSON.stringify(mode)})\` and/or REA tools to inspect the target and populate EVIDENCE.md + unknowns + OpenAPI contract.`,
      "   - Web app: capture 3-viewport layout (375/768/1440), DOM palette/fonts, network calls & API routes.",
      "   - Electron/JS app: inspect ASAR manifest or run `npx -y rea-agents@latest analyze-javascript-application <path> --json`.",
      "   - Native binary / archive / SQLite: extract headers, strings, archive/table schemas.",
      "2. BUILD: Build a clean-room equivalent inside this workspace (zero proprietary assets or secrets).",
      `3. CHECK: Verify tests/build and call \`craft_check_parity(projectId=${JSON.stringify(project.id)}, previewUrl=...)\`.`,
      "4. HANDOFF: Summarize evidence paths, test results, and remaining unknowns. The checklist does not establish parity or readiness; compare behavior independently.",
    ].join("\n");
    const task = await this.runtime.enqueueTask({
      agentId: agent.id,
      conversationId: conversation.id,
      title: `Craft & REA: ${input.question.slice(0, 54)}`,
      prompt,
    });
    project.taskId = task.id;
    project.updatedAt = now();
    this.store.upsertCraftProject(project);
    this.store.logActivity({
      kind: "rea.started",
      agentId: agent.id,
      summary: `${agent.name} started ${mode} Craft & REA study on ${input.target}`,
    });
    return { taskId: task.id, conversationId: conversation.id, projectId: project.id };
  }

  /** Write a .mcp.json snippet so supported external CLIs can connect to REA too. */
  mcpConfigSnippet(): Record<string, unknown> {
    return {
      mcpServers: {
        rea: {
          command: "npx",
          args: ["-y", "rea-agents@latest", "mcp"],
        },
      },
    };
  }
}

export function reaSkillId(): string {
  return "skill_rea_reverse_engineer";
}

export function newReaTaskTitle(target: string): string {
  return `Reverse-engineer ${target.replace(/^https?:\/\//, "").slice(0, 50)}`;
}

export function makeReaAgent(name = "REA Scout"): Partial<Agent> & { name: string } {
  return {
    id: id("agent"),
    name,
    role: "Reverse engineer",
    avatar: "🕵️",
    skills: [reaSkillId(), "skill_research"],
    instructions:
      "You investigate software with REA. You always cite evidence, state limitations, and build clean-room equivalents.",
    createdAt: now(),
  };
}
