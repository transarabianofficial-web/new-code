#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type { Agent, Message, ProviderId, Snapshot } from "@opencrew/contracts";
import { PROVIDERS, isProviderId } from "@opencrew/contracts";
import { startServer } from "@opencrew/server/server";
import { CrewClient, serverUrl } from "./client";
import { c, printAgent, printMessage, printTask, printWorkflow, statusColor, table } from "./render";

const HELP = `${c.bold}OpenCrew${c.reset} — local-first persistent AI teammates

${c.bold}Usage${c.reset}
  opencrew serve [--port 4777]        Start the server and web workspace
  opencrew chat [agent]               Chat with an agent (creates one if missing)
  opencrew agents                     List agents
  opencrew agent add <name> [opts]    Create an agent
      --provider opencode|openrouter|nvidia|groq|deepseek|glm|openai|anthropic-api|gemini-api|gemini|claude|codex|qwen|grok|ollama|lmstudio
      --model <id>                    e.g. opencode/big-pickle, deepseek/deepseek-r1:free
      --role <text>                   e.g. "Frontend engineer"
      --instructions <text>
      --skill <skillId>               repeatable
  opencrew agent rm <id>
  opencrew tasks [agentId]            Show the task queue
  opencrew send <agent> <message...>  Queue a message without opening chat
  opencrew keep-working <messageId>   Continue a stopped turn
  opencrew workflows                  List workflows
  opencrew workflow run <id>
  opencrew workflow approve <runId> [--reject]
  opencrew models [provider]          List hosted and local provider models
  opencrew providers                  Show provider API and CLI status
  opencrew rea <agent> <target> <question...>
  opencrew settings                   Show local settings
  opencrew settings set <key> <value>
  opencrew export                     Print a redacted JSON export

${c.bold}Environment${c.reset}
  OPENCREW_URL, OPENCREW_PORT, OPENCREW_HOST, OPENCREW_DATA_DIR, GEMINI_API_KEY, OPENAI_API_KEY
`;

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help" || command === "-h") {
    console.log(HELP);
    return;
  }

  if (command === "serve") {
    const portArg = rest.find((a) => a.startsWith("--port="));
    const port = portArg ? Number(portArg.split("=")[1]) : Number(rest[rest.indexOf("--port") + 1] ?? 0) || undefined;
    const host = process.env.OPENCREW_HOST ?? "127.0.0.1";
    if (!["127.0.0.1", "localhost", "::1"].includes(host.toLowerCase())) {
      console.warn("Warning: non-loopback binding exposes an API that is not fully authenticated. Use a trusted network and an authenticated proxy.");
    }
    const server = await startServer({ port, host });
    console.log(`${c.green}OpenCrew server listening on ${host}:${server.port}${c.reset}`);
    console.log(`${c.gray}Web UI at http://127.0.0.1:${server.port} (build apps/web first)${c.reset}`);
    return;
  }

  const client = new CrewClient(serverUrl());
  try {
    await client.connect();
  } catch {
    console.error(c.red + "Cannot reach OpenCrew at " + serverUrl() + "." + c.reset);
    console.error("Start it first: " + c.bold + "opencrew serve" + c.reset);
    process.exit(1);
  }
  const snapshot = client.snapshot!;

  try {
    switch (command) {
      case "agents": {
        if (snapshot.agents.length === 0) {
          console.log(`No agents yet. Create one: opencrew agent add "AGENT 01" --provider ${snapshot.settings.defaultProvider} --model ${snapshot.settings.defaultModel}`);
          break;
        }
        for (const agent of snapshot.agents) printAgent(agent);
        break;
      }
      case "agent": {
        const sub = rest[0];
        if (sub === "add") {
          const name = rest[1];
          if (!name) throw new Error("Usage: opencrew agent add <name> [--provider ...] [--model ...]");
          const providerArg = flag(rest, "--provider") ?? snapshot.settings.defaultProvider;
          if (!isProviderId(providerArg)) throw new Error(`Unknown provider: ${providerArg}`);
          const skills = flags(rest, "--skill");
          const agent = (await client.request({ type: "agent.create", input: {
            name,
            provider: providerArg as ProviderId,
            model: flag(rest, "--model"),
            role: flag(rest, "--role"),
            instructions: flag(rest, "--instructions"),
            skills: skills.length ? skills : undefined,
          } })) as Agent;
          console.log(`${c.green}Created${c.reset}`);
          printAgent(agent);
        } else if (sub === "rm") {
          const target = rest[1];
          if (!target) throw new Error("Usage: opencrew agent rm <id>");
          await client.request({ type: "agent.delete", id: target });
          console.log(`${c.green}Removed ${target}${c.reset}`);
        } else {
          throw new Error("Usage: opencrew agent add|rm ...");
        }
        break;
      }
      case "tasks": {
        const agentId = rest[0];
        const tasks = snapshot.tasks
          .filter((t) => !agentId || t.agentId === agentId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 30);
        if (tasks.length === 0) console.log("No tasks.");
        for (const task of tasks) {
          const agent = snapshot.agents.find((a) => a.id === task.agentId);
          printTask(task, agent?.name);
        }
        break;
      }
      case "send": {
        const target = rest[0];
        const text = rest.slice(1).join(" ");
        if (!target || !text) throw new Error("Usage: opencrew send <agent> <message...>");
        const agent = resolveAgent(snapshot, target);
        const conversation = snapshot.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
        if (!conversation) throw new Error("No conversation for agent");
        await client.request({ type: "message.send", conversationId: conversation.id, text });
        console.log(`${c.green}Queued for ${agent.name}${c.reset}`);
        break;
      }
      case "keep-working": {
        const messageId = rest[0];
        if (!messageId) throw new Error("Usage: opencrew keep-working <messageId>");
        await client.request({ type: "keep-working", messageId });
        console.log(`${c.green}Continuing...${c.reset}`);
        break;
      }
      case "workflows": {
        if (snapshot.workflows.length === 0) console.log("No workflows.");
        for (const workflow of snapshot.workflows) printWorkflow(workflow);
        const waiting = snapshot.workflowRuns.filter((r) => r.status === "waiting-approval");
        for (const run of waiting) console.log(`${c.yellow}⏸ ${run.id} waiting for approval${c.reset}`);
        break;
      }
      case "workflow": {
        const sub = rest[0];
        if (sub === "run") {
          const workflowId = rest[1];
          if (!workflowId) throw new Error("Usage: opencrew workflow run <id>");
          const run = await client.request({ type: "workflow.run", id: workflowId });
          console.log(`${c.green}Started${c.reset}`, run);
        } else if (sub === "approve") {
          const runId = rest[1];
          if (!runId) throw new Error("Usage: opencrew workflow approve <runId> [--reject]");
          await client.request({ type: "workflow.approve", runId, approved: !rest.includes("--reject") });
          console.log(`${c.green}Recorded${c.reset}`);
        } else throw new Error("Usage: opencrew workflow run|approve ...");
        break;
      }
      case "models": {
        const providerArg = rest[0] ?? "opencode";
        if (!isProviderId(providerArg)) throw new Error(`Unknown provider: ${providerArg}`);
        const provider = providerArg as ProviderId;
        const result = (await client.request({ type: "models.list", provider })) as { models: { id: string; name: string; free?: boolean }[] };
        table(
          result.models.map((m) => [m.id, m.name, m.free ? `${c.green}free${c.reset}` : ""]),
          ["ID", "Name", "Tier"],
        );
        break;
      }
      case "providers": {
        const result = (await client.request({ type: "providers.status" })) as { providers: { provider: string; installed: boolean; version?: string; detail?: string }[] };
        table(
          result.providers.map((p) => [
            p.provider,
            p.installed ? `${c.green}installed${c.reset}` : `${c.red}missing${c.reset}`,
            p.version ?? p.detail ?? "",
          ]),
          ["Provider", "Status", "Detail"],
        );
        break;
      }
      case "rea": {
        const target = rest[0];
        const targetPath = rest[1];
        const question = rest.slice(2).join(" ");
        if (!target || !targetPath || !question) throw new Error("Usage: opencrew rea <agent> <target> <question...>");
        const agent = resolveAgent(snapshot, target);
        const result = await client.request({ type: "rea.analyze", agentId: agent.id, target: targetPath, question });
        console.log(`${c.green}REA investigation queued${c.reset}`, result);
        break;
      }
      case "settings": {
        if (rest[0] === "set") {
          const key = rest[1];
          const value = rest[2];
          if (!key || value === undefined) throw new Error("Usage: opencrew settings set <key> <value>");
          const parsed = parseSetting(key, value);
          const settings = await client.request({ type: "settings.update", patch: { [key]: parsed } });
          console.log(settings);
        } else {
          console.log(snapshot.settings);
        }
        break;
      }
      case "export": {
        const response = await fetch(serverUrl().replace(/^ws/, "http").replace(/\/ws$/, "/api/export"));
        console.log(JSON.stringify(await response.json(), null, 2));
        break;
      }
      case "chat": {
        await chatLoop(client, snapshot, rest[0]);
        break;
      }
      default:
        console.log(HELP);
    }
  } finally {
    client.close();
  }
}

async function chatLoop(client: CrewClient, snapshot: Snapshot, agentRef?: string): Promise<void> {
  let agent: Agent;
  if (agentRef) {
    agent = resolveAgent(snapshot, agentRef);
  } else if (snapshot.agents.length > 0) {
    agent = snapshot.agents[0]!;
  } else {
    agent = (await client.request({ type: "agent.create", input: { name: "AGENT 01", provider: snapshot.settings.defaultProvider, model: snapshot.settings.defaultModel, role: "AI teammate" } })) as Agent;
    console.log(`${c.green}Created ${agent.name} with ${snapshot.settings.defaultProvider} (${snapshot.settings.defaultModel}).${c.reset}`);
  }
  let conversation = snapshot.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agent.id);
  if (!conversation) {
    conversation = (await client.request({ type: "conversation.create", input: { kind: "dm", title: agent.name, agentIds: [agent.id] } })) as typeof conversation;
  }

  const seen = new Set<string>();
  const render = (message: Message) => {
    if (message.conversationId !== conversation!.id) return;
    if (seen.has(message.id) && message.steps.length === 0) return;
    seen.add(message.id);
    printMessage(message);
  };
  client.on((event) => {
    if (event.type === "message.upsert") render(event.message);
    if (event.type === "toast") console.log(`${c.yellow}${event.text}${c.reset}`);
  });

  console.log(`${c.bold}Chatting with ${agent.name}${c.reset} ${c.gray}(${agent.provider}/${agent.model})${c.reset}`);
  console.log(`${c.gray}Type /quit to exit, /stop to stop the current turn, /continue to keep it working.${c.reset}`);

  const rl = createInterface({ input: stdin, output: stdout, prompt: `${c.blue}you${c.reset} > ` });
  rl.prompt();
  for await (const line of rl) {
    const text = line.trim();
    if (!text) { rl.prompt(); continue; }
    if (text === "/quit" || text === "/exit") break;
    if (text === "/stop") {
      await client.request({ type: "agent.stop", id: agent.id });
      rl.prompt();
      continue;
    }
    if (text === "/continue") {
      const last = [...seen].pop();
      if (last) await client.request({ type: "keep-working", messageId: last });
      rl.prompt();
      continue;
    }
    await client.request({ type: "message.send", conversationId: conversation!.id, text });
    rl.prompt();
  }
  rl.close();
}

function resolveAgent(snapshot: Snapshot, ref: string): Agent {
  const agent = snapshot.agents.find((a) => a.id === ref || a.name.toLowerCase() === ref.toLowerCase());
  if (!agent) throw new Error(`Agent not found: ${ref}`);
  return agent;
}

function flag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function flags(args: string[], name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i += 1) if (args[i] === name && args[i + 1]) out.push(args[i + 1]!);
  return out;
}

function parseSetting(key: string, value: string): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

main().catch((error) => {
  console.error(`${c.red}${error instanceof Error ? error.message : String(error)}${c.reset}`);
  process.exit(1);
});