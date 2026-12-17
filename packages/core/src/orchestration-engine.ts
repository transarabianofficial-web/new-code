import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { AgentTeam, TeamMemberRole, TeamRunPhase } from "@opencrew/contracts";

export interface CommercialStackRepo {
  id: string;
  repo: string;
  license: "MIT" | "Apache-2.0" | "BSD-2-Clause";
  layer: "desktop-shell" | "multi-agent-orchestrator" | "virtual-browser" | "office-files" | "desktop-gui" | "model-router";
  role: string;
  url: string;
}

export const COMMERCIAL_OSS_STACK: CommercialStackRepo[] = [
  {
    id: "stack_orkas",
    repo: "Orkas-AI/Orkas",
    license: "MIT",
    layer: "desktop-shell",
    role: "Local-first desktop multi-agent team Commander + 16 specialist roles + Office/CLI workspace patterns",
    url: "https://github.com/Orkas-AI/Orkas",
  },
  {
    id: "stack_open_cowork",
    repo: "OpenCoworkAI/open-cowork",
    license: "MIT",
    layer: "office-files",
    role: "Desktop coworker pattern for sandboxed Office file generation (DOCX, XLSX, PPTX, PDF) & MCP skills",
    url: "https://github.com/OpenCoworkAI/open-cowork",
  },
  {
    id: "stack_open_mausbot",
    repo: "milind-soni/OpenMausBot",
    license: "Apache-2.0",
    layer: "desktop-shell",
    role: "Apache 2.0 core multi-agent contacts sidebar, unread indicators, and inline command approval",
    url: "https://github.com/milind-soni/OpenMausBot",
  },
  {
    id: "stack_langgraphjs",
    repo: "langchain-ai/langgraphjs",
    license: "MIT",
    layer: "multi-agent-orchestrator",
    role: "In-process stateful LangGraph.js supervisor loop driving Context -> Orchestrate -> Create -> Validate -> Quality Gate",
    url: "https://github.com/langchain-ai/langgraphjs",
  },
  {
    id: "stack_crewai",
    repo: "crewAIInc/crewAI",
    license: "MIT",
    layer: "multi-agent-orchestrator",
    role: "Role-based hierarchical multi-agent crew delegation patterns",
    url: "https://github.com/crewAIInc/crewAI",
  },
  {
    id: "stack_autogen",
    repo: "microsoft/autogen",
    license: "MIT",
    layer: "multi-agent-orchestrator",
    role: "Group-chat huddle & multi-agent consensus patterns",
    url: "https://github.com/microsoft/autogen",
  },
  {
    id: "stack_openmanus",
    repo: "FoundationAgents/OpenManus",
    license: "MIT",
    layer: "multi-agent-orchestrator",
    role: "Autonomous general agent planning & execution engine",
    url: "https://github.com/FoundationAgents/OpenManus",
  },
  {
    id: "stack_browser_use",
    repo: "browser-use/browser-use",
    license: "MIT",
    layer: "virtual-browser",
    role: "AI web navigation, DOM inspection & autonomous virtual browser patterns",
    url: "https://github.com/browser-use/browser-use",
  },
  {
    id: "stack_playwright",
    repo: "microsoft/playwright",
    license: "Apache-2.0",
    layer: "virtual-browser",
    role: "Cross-browser automation architecture paired with CDP & Electron WebContentsView",
    url: "https://github.com/microsoft/playwright",
  },
  {
    id: "stack_agent_s",
    repo: "simular-ai/Agent-S",
    license: "Apache-2.0",
    layer: "desktop-gui",
    role: "Native macOS/Windows/Linux GUI computer-use bridge for desktop software (Photoshop, Premiere Pro, Word, Excel)",
    url: "https://github.com/simular-ai/Agent-S",
  },
  {
    id: "stack_ui_tars",
    repo: "bytedance/UI-TARS-desktop",
    license: "Apache-2.0",
    layer: "desktop-gui",
    role: "Multimodal Electron desktop GUI control agent protocol",
    url: "https://github.com/bytedance/UI-TARS-desktop",
  },
  {
    id: "stack_litellm",
    repo: "BerriAI/litellm",
    license: "MIT",
    layer: "model-router",
    role: "OpenAI-compatible unified gateway routing Any LLM across 100+ providers",
    url: "https://github.com/BerriAI/litellm",
  },
  {
    id: "stack_node_pty",
    repo: "microsoft/node-pty",
    license: "MIT",
    layer: "model-router",
    role: "MIT terminal PTY architecture for external CLI agent adapters",
    url: "https://github.com/microsoft/node-pty",
  },
];

const SupervisorState = Annotation.Root({
  teamName: Annotation<string>(),
  goal: Annotation<string>(),
  round: Annotation<number>(),
  maxRounds: Annotation<number>(),
  qualityScore: Annotation<number>(),
  qualityThreshold: Annotation<number>(),
  passed: Annotation<boolean>(),
  stopped: Annotation<boolean>(),
  phasesVisited: Annotation<TeamRunPhase[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
  selectedRoles: Annotation<TeamMemberRole[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
});

export interface GraphDispatchCallbacks {
  maxRounds?: number;
  onContext?: () => Promise<void> | void;
  onOrchestrate?: (round: number) => Promise<void> | void;
  onCreate?: (round: number) => Promise<void> | void;
  onValidate?: (round: number) => Promise<{ passed: boolean; score: number }> | { passed: boolean; score: number };
  onQualityGate?: (
    round: number,
    currentScore: number,
  ) => Promise<{ passed: boolean; score: number; stop?: boolean }> | { passed: boolean; score: number; stop?: boolean };
}

/**
 * MIT LangGraph.js Stateful Supervisor Loop for OpenCrew Multi-Agent Teams:
 *   START -> context -> orchestrate -> create -> validate -> quality_gate -> (loop | END)
 */
export async function executeSupervisorGraph(
  team: AgentTeam,
  goal: string,
  callbacks: GraphDispatchCallbacks,
): Promise<{
  finalScore: number;
  passed: boolean;
  roundsExecuted: number;
  phasesVisited: TeamRunPhase[];
}> {
  const maxRounds = Math.max(1, callbacks.maxRounds ?? (team.principles.maxRounds || 3));
  const threshold = Math.max(50, Math.min(100, team.principles.qualityThreshold || 85));

  const graph = new StateGraph(SupervisorState)
    .addNode("context", async () => {
      await callbacks.onContext?.();
      return {
        phasesVisited: ["context"] as TeamRunPhase[],
        selectedRoles: Array.from(new Set(team.members.map((m) => m.teamRole))),
      };
    })
    .addNode("orchestrate", async (state) => {
      const nextRound = state.round + 1;
      await callbacks.onOrchestrate?.(nextRound);
      return {
        round: nextRound,
        phasesVisited: ["orchestrate"] as TeamRunPhase[],
      };
    })
    .addNode("create", async (state) => {
      await callbacks.onCreate?.(state.round);
      return {
        phasesVisited: ["create"] as TeamRunPhase[],
      };
    })
    .addNode("validate", async (state) => {
      const verdict = (await callbacks.onValidate?.(state.round)) ?? { passed: true, score: 90 };
      return {
        qualityScore: verdict.score,
        passed: verdict.passed && verdict.score >= state.qualityThreshold,
        phasesVisited: ["validate"] as TeamRunPhase[],
      };
    })
    .addNode("quality_gate", async (state) => {
      const verdict = (await callbacks.onQualityGate?.(state.round, state.qualityScore)) ?? {
        passed: state.passed,
        score: state.qualityScore,
      };
      return {
        qualityScore: verdict.score,
        passed: verdict.passed && verdict.score >= state.qualityThreshold,
        stopped: Boolean(verdict.stop),
        phasesVisited: ["quality-gate"] as TeamRunPhase[],
      };
    })
    .addEdge(START, "context")
    .addEdge("context", "orchestrate")
    .addEdge("orchestrate", "create")
    .addEdge("create", "validate")
    .addEdge("validate", "quality_gate")
    .addConditionalEdges("quality_gate", (state) => {
      if (state.passed || state.stopped || state.round >= state.maxRounds) return END;
      return "orchestrate";
    })
    .compile();

  const finalState = await graph.invoke({
    teamName: team.name,
    goal,
    round: 0,
    maxRounds,
    qualityScore: 0,
    qualityThreshold: threshold,
    passed: false,
    stopped: false,
    phasesVisited: [],
    selectedRoles: [],
  });

  return {
    finalScore: finalState.qualityScore,
    passed: finalState.passed,
    roundsExecuted: finalState.round,
    phasesVisited: finalState.phasesVisited,
  };
}
