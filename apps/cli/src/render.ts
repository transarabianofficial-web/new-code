import type { Agent, AgentTask, Message, Workflow } from "@opencrew/contracts";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: string) => (useColor ? `\x1b[${code}m` : "");
export const c = {
  reset: wrap("0"),
  bold: wrap("1"),
  dim: wrap("2"),
  red: wrap("31"),
  green: wrap("32"),
  yellow: wrap("33"),
  blue: wrap("34"),
  magenta: wrap("35"),
  cyan: wrap("36"),
  gray: wrap("90"),
};

export function statusColor(status: string): string {
  if (["idle", "done", "connected"].includes(status)) return c.green;
  if (["working", "running", "queued"].includes(status)) return c.yellow;
  if (["error", "failed", "limited"].includes(status)) return c.red;
  return c.gray;
}

export function printAgent(agent: Agent): void {
  console.log(
    `${agent.avatar} ${c.bold}${agent.name}${c.reset} ${c.gray}${agent.role}${c.reset}\n` +
      `   ${statusColor(agent.status)}● ${agent.status}${c.reset}  ${c.cyan}${agent.provider}/${agent.model}${c.reset}\n` +
      `   ${c.gray}${agent.workspacePath}${c.reset}`,
  );
}

export function printTask(task: AgentTask, agentName?: string): void {
  console.log(
    `${statusColor(task.status)}${task.status.padEnd(16)}${c.reset} ${c.bold}${task.title}${c.reset} ${c.gray}${agentName ?? task.agentId}${c.reset}`,
  );
}

export function printMessage(message: Message): void {
  const who = message.role === "user" ? `${c.blue}${message.authorName}${c.reset}` : `${c.magenta}${message.authorName}${c.reset}`;
  console.log(`\n${who} ${c.gray}${new Date(message.createdAt).toLocaleTimeString()}${c.reset}`);
  for (const step of message.steps) {
    const icon = step.status === "error" ? "✗" : step.status === "running" ? "◐" : "✓";
    const color = step.status === "error" ? c.red : step.status === "running" ? c.yellow : c.green;
    console.log(`  ${color}${icon}${c.reset} ${c.gray}${step.title}${c.reset}`);
  }
  if (message.text) console.log(message.text);
  if (message.usage) {
    console.log(
      `${c.gray}  ${message.usage.inputTokens} in / ${message.usage.outputTokens} out` +
        (message.usage.costUsd ? ` / $${message.usage.costUsd.toFixed(4)}` : "") +
        ` / ${(message.usage.durationMs / 1000).toFixed(1)}s${c.reset}`,
    );
  }
  if (message.stoppedEarly) console.log(`${c.yellow}  ⏸ Stopped early — run: opencrew keep-working ${message.id}${c.reset}`);
}

export function printWorkflow(workflow: Workflow): void {
  console.log(`${workflow.icon} ${c.bold}${workflow.name}${c.reset} ${c.gray}${workflow.id}${c.reset}`);
  console.log(`   ${workflow.steps.map((s) => s.title).join(` ${c.gray}→${c.reset} `)}`);
  if (workflow.schedule) console.log(`   ${c.gray}schedule: ${workflow.schedule}${c.reset}`);
}

export function table(rows: string[][], headers: string[]): void {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => strip(r[i] ?? "").length)));
  const line = (cells: string[]) => cells.map((cell, i) => cell.padEnd(widths[i]! + (cell.length - strip(cell).length))).join("  ");
  console.log(c.bold + line(headers) + c.reset);
  console.log(c.gray + widths.map((w) => "─".repeat(w)).join("  ") + c.reset);
  for (const row of rows) console.log(line(row));
}

function strip(text: string): string {
  return text.replace(/\x1b\[\d+m/g, "");
}