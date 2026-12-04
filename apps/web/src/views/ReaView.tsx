import { useState } from "react";
import { Binary, ExternalLink, FileSearch, Globe, Play, ShieldCheck, Terminal } from "lucide-react";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { Avatar, Button, Card, Input, SectionHeader, Select, Textarea } from "../components/ui";
import { useStandaloneAgents, useStore } from "../lib/store";

const TARGETS = [
  { id: "web", label: "Website / web app", icon: <SubSectionIcon name="computer-use" size="sm" active />, hint: "URL, routes, network calls, UI behavior" },
  { id: "electron", label: "Electron / JS app", icon: <SubSectionIcon name="code" size="sm" active />, hint: "ASAR or app directory" },
  { id: "binary", label: "Native binary", icon: <SubSectionIcon name="terminal" size="sm" active />, hint: "Ghidra, IDA, Hopper, LLDB" },
];

export function ReaView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [agentId, setAgentId] = useState(standaloneAgents[0]?.id ?? "");
  const [target, setTarget] = useState("");
  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const reaSkill = store.skills.find((s) => s.id === "skill_rea_reverse_engineer");
  const reaMcp = store.mcpServers.find((m) => m.id === "mcp_rea");

  const start = async () => {
    if (!agentId || !target.trim() || !question.trim()) return;
    setRunning(true);
    try {
      const data = (await store.request({ type: "rea.analyze", agentId, target: target.trim(), question: question.trim() })) as { taskId: string };
      setResult(`Investigation queued (${data.taskId}). Follow it in the agent chat.`);
      const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agentId);
      if (conv) {
        store.setActiveConversationId(conv.id);
        setTimeout(() => store.setView({ kind: "chat" }), 600);
      }
    } catch (error) {
      setResult(error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-8 py-8 space-y-6">
        <SectionHeader
          icon="rea"
          title="REA Lab"
          subtitle="Reverse-engineer any app, then build a clean equivalent in the workspace."
          actions={<Avatar value={store.agents.find((a) => a.id === agentId)?.avatar ?? "/avatars/scout.png"} size={56} color="#8b5cf6" status={store.agents.find((a) => a.id === agentId)?.status} />}
        />

        <Card className="p-5">
          <div className="grid grid-cols-3 gap-3 mb-5">
            {TARGETS.map((item) => (
              <div key={item.id} className="rounded-xl border border-ink-800 bg-ink-900 p-3.5">
                <div className="flex items-center gap-2 text-sm text-ink-200">{item.icon} {item.label}</div>
                <p className="text-[11px] text-ink-500 mt-1">{item.hint}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-[200px_1fr] gap-3">
              <div>
                <label className="text-xs font-medium text-ink-300">Agent</label>
                <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="mt-1.5 w-full">
                  <option value="">Select an agent</option>
                  {standaloneAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-ink-300">Target</label>
                <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="https://example.com or /path/to/app.asar" className="mt-1.5" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-ink-300">What should it understand and rebuild?</label>
              <Textarea value={question} onChange={(e) => setQuestion(e.target.value)} rows={3}
                placeholder="Understand how the search ranking works, show evidence, and build an equivalent for my project."
                className="mt-1.5" />
            </div>
            <div className="flex items-center gap-3">
              <Button variant="primary" onClick={() => void start()} disabled={running || !agentId || !target.trim() || !question.trim()}>
                <Play size={13} /> {running ? "Queuing…" : "Start investigation"}
              </Button>
              {result && <span className="text-xs text-ink-400">{result}</span>}
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-4 mt-5">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <SubSectionIcon name="mcp" size="xs" active />
              <span>REA MCP server</span>
            </div>
            <p className="text-xs text-ink-400 mt-1.5 leading-relaxed">
              {reaMcp ? `${reaMcp.name} · ${reaMcp.command} ${reaMcp.args.join(" ")}` : "Not configured"}
            </p>
            <p className="text-[11px] text-ink-500 mt-2">
              Attaching the REA skill to an agent enables the MCP server and its reverse-engineering tools.
            </p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => void store.request({ type: "mcp.upsert", server: { id: "mcp_rea", name: "REA (Reverse Engineer Anything)", enabled: true } })}>
              {reaMcp?.enabled ? "Enabled" : "Enable REA MCP"}
            </Button>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <SubSectionIcon name="server-general" size="xs" active />
              <span>Evidence-first workflow</span>
            </div>
            <ol className="text-xs text-ink-400 mt-1.5 space-y-1 list-decimal ml-4 leading-relaxed">
              <li>Observe the target with REA tools.</li>
              <li>Record EVIDENCE.md with modules, requests and strings.</li>
              <li>Explain the feature and its limitations.</li>
              <li>Build a clean equivalent in the workspace.</li>
              <li>Verify it runs and report the result.</li>
            </ol>
          </Card>
        </div>

        {reaSkill && (
          <Card className="p-4 mt-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <SubSectionIcon name="skills-mcp" size="xs" active />
              <span>{reaSkill.name}</span>
            </div>
            <p className="text-xs text-ink-400 mt-1">{reaSkill.description}</p>
            <a href="https://github.com/morluto/rea" target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs text-[var(--color-accent-soft)] mt-2 hover:underline">
              morluto/rea on GitHub <ExternalLink size={11} />
            </a>
          </Card>
        )}
      </div>
    </div>
  );
}
