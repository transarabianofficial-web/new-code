import { useMemo, useState } from "react";
import { Ban, RotateCcw } from "lucide-react";
import { Avatar, Badge, Button, Card, EmptyState, SectionHeader, SectionTitle, StatusDot } from "../components/ui";
import { Section3DIcon, SubSectionIcon } from "../components/Bevel3DIcons";
import { useStore } from "../lib/store";
import { clock, cx, timeAgo, usd } from "../lib/format";

export function TasksView() {
  const store = useStore();
  const [filter, setFilter] = useState<"all" | "active" | "done">("all");
  const tasks = useMemo(() => {
    const sorted = [...store.tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (filter === "active") return sorted.filter((t) => t.status === "queued" || t.status === "running" || t.status === "waiting-approval");
    if (filter === "done") return sorted.filter((t) => t.status === "done" || t.status === "failed" || t.status === "cancelled");
    return sorted;
  }, [store.tasks, filter]);

  const running = store.tasks.filter((t) => t.status === "running").length;
  const queued = store.tasks.filter((t) => t.status === "queued").length;
  const done = store.tasks.filter((t) => t.status === "done").length;

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
        <SectionHeader
          icon="tasks"
          title="Task Queue"
          subtitle="Every request waits in line. Agents pick work up when they are free."
          actions={
            <>
              {(["all", "active", "done"] as const).map((key) => (
                <Button key={key} size="sm" variant={filter === key ? "primary" : "secondary"} onClick={() => setFilter(key)}>
                  <SubSectionIcon name={key} size="xs" active={filter === key} />
                  <span>{key[0]!.toUpperCase() + key.slice(1)}</span>
                </Button>
              ))}
            </>
          }
        />

        <div className="grid grid-cols-3 gap-3 mb-6">
          <StatCard label="Running" value={running} tone="amber" />
          <StatCard label="Queued" value={queued} tone="sky" />
          <StatCard label="Turns finished" value={done} tone="emerald" />
        </div>

        {tasks.length === 0 ? (
          <EmptyState icon={<Section3DIcon name="tasks" size="lg" active />} title="No tasks yet" body="Send a message to an agent and it will appear here." />
        ) : (
          <Card>
            <div className="divide-y divide-ink-800">
              {tasks.map((task) => {
                const agent = store.agents.find((a) => a.id === task.agentId);
                return (
                  <div key={task.id} className="px-4 py-3 flex items-center gap-3 hover:bg-ink-800/40 transition-colors">
                    <StatusDot status={task.status} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-ink-100 truncate">{task.title}</div>
                      <div className="text-xs text-ink-400 flex items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Avatar value={agent?.avatar ?? "/avatars/atlas.png"} size={22} color={agent?.color} status={task.status === "running" || task.status === "queued" ? "working" : agent?.status} />
                          {agent?.name ?? task.agentId}
                        </span>
                        <span>·</span>
                        <span>{timeAgo(task.createdAt)}</span>
                        {task.continuations > 0 && <><span>·</span><span>{task.continuations} continuations</span></>}
                        {task.retryOfTaskId && <><span>·</span><span title={task.retryOfTaskId}>Retry of {task.retryOfTaskId}</span></>}
                        {task.error && <span className="text-red-400 truncate">· {task.error}</span>}
                      </div>
                    </div>
                    <Badge tone={task.status === "done" ? "green" : task.status === "failed" ? "red" : task.status === "running" ? "yellow" : "neutral"}>
                      {task.status}
                    </Badge>
                    {task.status === "done" && (
                      <Badge tone="neutral">Not independently verified</Badge>
                    )}
                    {task.contextOmissions && (task.contextOmissions.omittedMessages > 0 || task.contextOmissions.truncatedMessages > 0) && (
                      <span className="text-xs text-amber-300" title="Earlier context may contain requirements the agent did not receive in full.">
                        Context incomplete: {task.contextOmissions.omittedMessages} omitted, {task.contextOmissions.truncatedMessages} shortened
                      </span>
                    )}
                    {(task.status === "queued" || task.status === "running") && (
                      <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "task.cancel", id: task.id })}>
                        <Ban size={13} /> Cancel
                      </Button>
                    )}
                    {(task.status === "failed" || task.status === "cancelled") && (
                      <Button size="sm" variant="ghost" onClick={() => {
                        if (confirm("A retry can repeat actions or external side effects. Inspect the previous task and any external systems before continuing. Queue a new retry?")) {
                          void store.request({ type: "task.retry", id: task.id, confirmed: true });
                        }
                      }}>
                        <RotateCcw size={13} /> Retry
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: number; tone: "amber" | "sky" | "emerald" }) {
  const colors = { amber: "text-amber-300", sky: "text-sky-300", emerald: "text-emerald-300" };
  return (
    <Card className="p-4">
      <div className="text-xs text-ink-400">{label}</div>
      <div className={cx("text-2xl font-semibold mt-1", colors[tone])}>{value}</div>
    </Card>
  );
}
