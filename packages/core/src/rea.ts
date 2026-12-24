import type { Agent, McpServer } from "@opencrew/contracts";
import { DEFAULT_REA_MCP } from "./catalog";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { id, now } from "./util";

/**
 * REA (Reverse Engineer Anything) integration, from github.com/morluto/rea.
 *
 * Two surfaces:
 *  1. An MCP server attached to agents so they can call REA tools directly.
 *  2. A one-shot "analyze this target" task that runs the REA CLI and asks the
 *     agent to explain the evidence and build an equivalent.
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
    if (!agent.skills.includes("skill_rea_reverse_engineer")) {
      agent.skills.push("skill_rea_reverse_engineer");
    }
    agent.updatedAt = now();
    return this.store.upsertAgent(agent);
  }

  /**
   * Queue a reverse-engineering investigation. The agent is told to use REA,
   * gather evidence, then implement an equivalent in its workspace.
   */
  async analyze(input: { agentId: string; target: string; question: string }): Promise<{ taskId: string; conversationId: string }> {
    if (this.store.teams.some((team) => team.domain === "video-production" && team.members.some((member) => member.agentId === input.agentId))) {
      throw new Error("YouTube specialists can only be invoked through the sequential production pipeline and its approval gates.");
    }
    const agent = this.enableForAgent(input.agentId);
    const conversation = this.runtime.ensureDm(agent.id);
    const prompt = [
      `Reverse-engineer this target with REA: ${input.target}`,
      "",
      `Question: ${input.question}`,
      "",
      "Workflow:",
      "1. Use the REA MCP tools or the REA CLI to inspect the target.",
      "   - Web app: capture network calls, routes, and UI behavior.",
      "   - Electron/JS app: `npx -y rea-agents@latest analyze-javascript-application <path> --json`.",
      "   - Native binary: use REA's Ghidra/IDA/Hopper bridge.",
      "2. Write EVIDENCE.md with the modules, functions, requests, strings and screenshots that support each finding.",
      "3. Explain how the feature works and list limitations.",
      "4. Build an equivalent implementation in this workspace (no proprietary assets).",
      "5. Verify it runs and summarize what you built.",
    ].join("\n");
    const task = await this.runtime.enqueueTask({
      agentId: agent.id,
      conversationId: conversation.id,
      title: `REA: ${input.question.slice(0, 60)}`,
      prompt,
    });
    this.store.logActivity({
      kind: "rea.started",
      agentId: agent.id,
      summary: `${agent.name} is reverse-engineering ${input.target}`,
    });
    return { taskId: task.id, conversationId: conversation.id };
  }

  /** Write a .mcp.json snippet so external CLIs (Claude/Gemini/OpenCode) can use REA too. */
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
