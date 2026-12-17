#!/usr/bin/env node
/**
 * OpenCrew setup: checks Node, installs workspace deps, and can install the agent CLIs
 * OpenCrew drives OpenCode, Gemini CLI, Claude Code, Codex, Qwen, and Grok from ~/.opencrew without sudo.
 *
 * Usage:
 *   node scripts/setup.mjs                      # check only
 *   node scripts/setup.mjs --install-providers  # install missing CLIs
 *   node scripts/setup.mjs --install-providers --global  # use global npm instead
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const root = process.cwd();
const args = new Set(process.argv.slice(2));

const which = (cmd) => {
  const result = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim().split(/\r?\n/)[0] : null;
};
const run = (cmd, cmdArgs, opts = {}) => {
  console.log(`\n> ${cmd} ${cmdArgs.join(" ")}`);
  return spawnSync(cmd, cmdArgs, { stdio: "inherit", shell: process.platform === "win32", ...opts }).status === 0;
};

console.log("OpenCrew setup");
console.log("=============");
const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 20) {
  console.error(`Node 20+ is required. You have ${process.versions.node}.`);
  process.exit(1);
}

if (!existsSync(join(root, "node_modules"))) {
  console.log("Installing workspace dependencies...");
  if (!run("npm", ["install", "--no-audit", "--no-fund"], { cwd: root })) process.exit(1);
} else {
  console.log("Dependencies already installed.");
}

const providers = [
  { id: "opencode", name: "OpenCode (free models)", cmd: "opencode", pkg: "opencode-ai" },
  { id: "gemini", name: "Gemini CLI", cmd: "gemini", pkg: "@google/gemini-cli" },
  { id: "claude", name: "Claude Code", cmd: "claude", pkg: "@anthropic-ai/claude-code" },
  { id: "codex", name: "Codex CLI", cmd: "codex", pkg: "@openai/codex" },
  { id: "qwen", name: "Qwen Code", cmd: "qwen", pkg: "@qwen-code/qwen-code" },
  { id: "grok", name: "Grok CLI", cmd: "grok", pkg: "@vibe-kit/grok-cli" },
];

const prefix = join(homedir(), ".opencrew", "cli-node-modules");
const binDir = join(homedir(), ".opencrew", "bin");

console.log("\nProvider CLIs");
for (const provider of providers) {
  const found = which(provider.cmd);
  console.log(`  ${found ? "✓" : "✗"} ${provider.name}${found ? ` (${found})` : ""}`);
}

if (args.has("--install-providers")) {
  for (const provider of providers) {
    if (which(provider.cmd)) continue;
    console.log(`\nInstalling ${provider.name} (${provider.pkg})...`);
    const ok = args.has("--global")
      ? run("npm", ["install", "-g", "--no-audit", "--no-fund", `${provider.pkg}@latest`])
      : run("npm", ["install", "--prefix", prefix, "--no-audit", "--no-fund", "--no-package-lock", `${provider.pkg}@latest`]);
    if (!ok) console.error(`  Failed to install ${provider.pkg}. Try: npm install -g ${provider.pkg}`);
  }
  console.log(`\nCLIs are installed under ${prefix}.`);
  console.log(`Add ${binDir} to your PATH if a CLI is not detected.`);
  console.log("OpenCrew also auto-detects CLIs in ~/.opencrew/bin, ~/.opencode/bin, ~/.local/bin and PATH.");
}

console.log("\nNext steps");
console.log("  1. npm run build                 # build the web workspace");
console.log("  2. npm run dev:server            # start the server on :4777");
console.log("  3. Open http://localhost:4777 and create an agent");
console.log("\nOr use the CLI:");
console.log("  npm run cli -- agents");
console.log("  npm run cli -- chat Atlas");
console.log("\nOptional: node scripts/setup.mjs --install-providers");
