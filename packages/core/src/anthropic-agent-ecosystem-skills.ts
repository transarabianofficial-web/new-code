import type { Skill } from "@opencrew/contracts";

/**
 * OpenCrew-native guidance adapted from these public repositories:
 * - anthropics/claude-agent-sdk-typescript @ 147a07e58f674d0bc4071bcad7f0b8afbc468a1b
 * - anthropics/claude-code @ 2e0468c387578a14e6f5facb759beb661cccb7cb
 * - anthropics/sandbox-runtime @ 49abe53d05cc28c6de5cf9d556aa397598608ffd
 * - anthropics/claude-plugins-official @ c9308d8f85c0dd11919e9c9620743e5246980241
 *
 * Prompts are re-authored for OpenCrew. Upstream source code, scripts, sample
 * plugins, and provider credentials are not copied or assumed to be installed.
 */
const sharedTargets: Skill["targets"] = ["agents", "claude", "gemini"];
const claudeTargets: Skill["targets"] = ["agents", "claude"];
const sourceTag = "anthropic-agent-ecosystem";

function ecosystemSkill(input: Omit<Skill, "builtin">): Skill {
  return {
    ...input,
    targets: [...input.targets],
    builtin: true,
    tags: [...new Set([...(input.tags ?? []), sourceTag])],
  };
}

export const ANTHROPIC_AGENT_ECOSYSTEM_SKILLS: Skill[] = [
  ecosystemSkill({
    id: "skill_claude_agent_sdk_typescript",
    name: "Claude Agent SDK for TypeScript",
    description: "Integrate the Claude Agent SDK into TypeScript applications with version-aware APIs, least-privilege tools, resilient streaming, and testable session handling.",
    category: "engineering",
    targets: claudeTargets,
    tags: ["typescript", "claude-agent-sdk", "agents", "streaming", "permissions"],
    instructions: `Use when building or maintaining a Node.js/TypeScript application that embeds the Claude Agent SDK.

1. Decide whether the requirement calls for the Agent SDK, the Claude Code CLI, or a direct model API. Check the installed package version, Node engine, current official documentation, and package type definitions before using an API. Do not copy an example from another release or guess method, event, permission, or option names.
2. Define the agent's working directory, tools, external services, maximum work, timeout, cancellation behavior, and user approval boundary before implementation. Grant the smallest tool set that meets the task; never disable permission checks or use a broad bypass flag in a production flow.
3. Wrap the SDK behind a narrow application adapter. Handle the documented event variants separately: initialization/session identity, streamed assistant/tool activity, final result, and failures. Treat intermediate output as incomplete until a successful terminal result arrives, and handle unknown future events safely.
4. Keep session IDs tied to the correct user, project, and authorization scope. Resume only with an ID returned by the SDK, prevent unsafe concurrent writes to one session, and propagate cancellation to outstanding work. Bound queued prompts, output size, and retry loops.
5. Keep API keys and private prompts out of browser bundles, logs, error messages, and test fixtures. Explain the provider's applicable data handling and terms when designing a product feature that sends user content to the SDK.
6. Test the adapter and event handling with deterministic fakes or fixtures without provider credentials. Put live-provider tests behind explicit opt-in environment checks; exercise tool denial, malformed or unknown events, cancellation, timeout, final errors, and a successful round trip. Document the exact verification performed and remaining limits.`,
  }),
  ecosystemSkill({
    id: "skill_agent_sdk_session_store",
    name: "Agent SDK Session Store Adapters",
    description: "Design and verify durable agent transcript stores with ordered appends, isolated sessions, safe resume behavior, and explicit retention controls.",
    category: "engineering",
    targets: claudeTargets,
    tags: ["session-store", "persistence", "transcripts", "typescript", "conformance-tests"],
    instructions: `Use when implementing a persistent transcript/session-store adapter for the Claude Agent SDK or a compatible TypeScript agent runtime.

1. Read the SessionStore interface from the exact installed SDK version. Confirm required and optional methods, entry types, sub-session semantics, timestamp units, and the expected behavior for an unknown key; do not treat reference adapters as a production contract.
2. Namespace records by every scope key required by the interface (for example project, session, and optional subpath). Keep main and subagent transcripts isolated. Parameterize database queries and validate any configurable table, bucket, or key prefix before using it.
3. Preserve append order across batches and concurrent writers. Make each append atomic where the backend permits, define a stable ordering key, make empty appends harmless, and return data in the exact order expected by resume. Keep listing and deletion scoped to the intended project/session; do not expose sub-session records as independent top-level sessions unless the contract requires it.
4. Treat transcript contents as sensitive conversation data. Apply tenant authorization and encryption appropriate to the system, redact logs, define retention/TTL and deletion behavior, and explain what local copies or mirrors remain. Do not claim that the SDK automatically manages application-store retention.
5. Build a backend-independent contract suite using a fresh isolated namespace per test. Cover append/load round trips, multiple appends, ordering, missing keys, project/session/subpath isolation, optional listing/deletion, error handling, and resume. Use mock-backed tests for normal CI and environment-gated live tests for real databases/object stores.
6. Load-test expected concurrency, pagination, and transcript size. Surface persistence failures in observable status/metrics without silently pretending a session is durably resumable; avoid blocking interactive output indefinitely on a storage outage. Document backend-specific limits and recovery procedures.`,
  }),
  ecosystemSkill({
    id: "skill_ai_ci_workflow_security",
    name: "AI-Powered CI Workflow Security",
    description: "Harden GitHub Actions and other CI jobs that invoke coding agents against prompt injection, excessive permissions, secret exposure, and unbounded network access.",
    category: "security",
    targets: sharedTargets,
    tags: ["github-actions", "ci-security", "prompt-injection", "least-privilege", "egress"],
    instructions: `Use when adding or reviewing CI/CD workflows that invoke an AI coding agent, Claude Code, an agent action, or model-driven tools.

1. Classify every input to the agent—pull-request diffs, issue text, comments, artifacts, and generated files—as potentially adversarial. Do not expose trusted credentials or write-capable tokens to jobs processing untrusted contributions.
2. Separate read-only analysis from code mutation, pushing, publishing, deployment, or secret access. Use ephemeral isolated runners for untrusted work; require an explicit human or protected-environment approval before consequential writes.
3. Set the CI platform's permissions to the minimum needed, pin third-party actions to reviewed immutable revisions where practical, and avoid logging environment variables, tokens, prompts, or private file contents. Do not confuse the agent's tool policy with the workflow's own GitHub permissions.
4. Restrict runner egress to the smallest documented host allowlist when feasible. Treat a hostname allowlist as only one layer: check DNS/private-address behavior, proxy bypasses, and access to local services or cloud metadata for the runner platform.
5. Configure the agent's permission mode and allowed/disallowed tools using the current action/CLI documentation and supported version. Do not use a permission-bypass mode, grant wildcard tools, or assume a policy flag has the same semantics across providers and releases.
6. Add a deterministic workflow guard that checks required isolation, permissions, egress, and tool-policy invariants. Test both an accepted fixture and a deliberately unsafe fixture; document narrow exceptions with an owner and reason rather than weakening or skipping the guard.
7. Verify that failure, cancellation, retries, and artifact upload paths do not leak secrets or execute untrusted output in a privileged follow-up job. Report the exact security boundaries that were tested and any runner/provider limits.`,
  }),
  ecosystemSkill({
    id: "skill_agent_sandbox_policy",
    name: "Agent Sandbox Policy Design & Verification",
    description: "Design least-privilege filesystem and network boundaries for agent processes, then test that enforcement works and fails safely on the target platform.",
    category: "security",
    targets: sharedTargets,
    tags: ["sandbox", "filesystem-policy", "network-policy", "agent-security", "verification"],
    instructions: `Use when configuring or evaluating an OS-level sandbox for an AI agent, shell tool, local MCP server, or other model-invoked process.

1. Write down the threat model: protected files and services, attacker-controlled inputs, process descendants, credentials, network destinations, operating systems, and consequences of a sandbox escape. Keep sandboxing layered with application authorization and tool approval.
2. Read the exact runtime version's schema and platform documentation before writing policy. Distinguish read and write rule precedence, empty-list meanings, unsupported controls, default behavior, and configuration-load failures. Never assume that a setting, CLI flag, container, or proxy provides a boundary it does not enforce.
3. Start with minimal filesystem access: allow writes only in the task workspace and necessary temporary paths, explicitly protect credentials and sensitive config, and review symlink/path behavior. Start with outbound network denied and add narrowly scoped destinations only when needed; avoid broad wildcards and verify resolved-address, loopback, private-network, and metadata protections.
4. Ensure the sandbox wraps the actual agent tool process tree and determine which MCP servers, browser processes, helpers, and remote services run outside that boundary. Check child-process inheritance, sockets, environment variables, proxy settings, and any host-mounted paths.
5. Fail closed when the policy is malformed, the runtime is missing, the platform cannot enforce a required control, or a wrapper silently falls back to an unsandboxed command. Surface the failure to the operator; do not report a sandboxed run based only on a config file or successful process start.
6. Validate with harmless positive and negative probes on each supported platform: expected workspace read/write succeeds; a protected path, unapproved host, and sensitive local/metadata destination fail; allowed exceptions work only in scope. Capture redacted violation evidence and test enforcement after runtime/config upgrades.
7. Record residual risks and runtime version. Treat research-preview APIs and example settings as provisional, and do not copy a policy across operating systems without revalidation.`,
  }),
  ecosystemSkill({
    id: "skill_claude_code_plugin_development",
    name: "Claude Code Plugin Development",
    description: "Plan, package, validate, and safely distribute Claude Code plugins that combine skills, agents, hooks, MCP servers, and user configuration.",
    category: "engineering",
    targets: claudeTargets,
    tags: ["claude-code", "plugins", "hooks", "mcp", "skill-authoring"],
    instructions: `Use when creating, reviewing, or maintaining an extension packaged for Claude Code's plugin system. For a standalone SKILL.md, use the separate Skill Authoring skill; this workflow covers plugin structure and component wiring.

1. Confirm the target Claude Code version and read its current plugin documentation plus a minimal official example. Choose only the components the use case needs: skills, subagents, hooks, MCP/LSP configuration, and settings. Do not reproduce the entire plugin toolkit for a one-skill task.
2. Use the documented plugin layout for the target version. In the current official examples, plugin metadata lives at ".claude-plugin/plugin.json" while component folders live at the plugin root. Prefer skills for new reusable/user-invoked workflows where supported; treat legacy command formats and component auto-discovery rules as version-dependent.
3. Treat the plugin name/slug as a stable identifier once users can install it. Keep display text separate and plan an explicit migration if a published identifier must change. Validate manifest paths, names, frontmatter, JSON, and referenced files rather than trusting a successful file write.
4. Keep hooks narrow and deterministic where possible. Parse event input as untrusted data, validate types and sizes, avoid shell interpolation/eval, bound runtime, and make allow/deny behavior explicit. Keep MCP credentials outside committed manifests and grant only required server capabilities.
5. Review every bundled executable, dependency, hook, MCP endpoint, permission, license, and data flow before installation or distribution. An official marketplace is not a guarantee that every plugin or external dependency is safe; do not blindly install third-party plugins.
6. Validate with the current Claude Code plugin validator if available, then test discovery, activation triggers, allowed tools, hooks, MCP startup, error handling, and uninstall/upgrade behavior in a disposable profile/worktree. Include a negative case and report what could not be exercised.
7. Check current distribution guidance before publishing. Do not assume a repository marketplace manifest lists every plugin or remains the supported submission route; document the tested Claude Code version, installation source, permissions, and maintenance owner.`,
  }),
];
