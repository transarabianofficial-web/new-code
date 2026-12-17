# AI Skill Supply-Chain Auditor

OpenCrew includes a built-in **AI Skill Supply-Chain Auditor** (`skill_sec_ai_skill_supply_chain_auditor`) and an in-app **Skill Package Scanner** in Security → Skill/MCP Scanner & Pins. The auditor is a defensive, read-only pre-install review workflow; the scanner can inspect a user-selected skill folder or multiple UTF-8 text files, returns per-file findings plus bounded cross-file indicators, and records an audit summary. Sentinel Audit receives the auditor by default, and the Software Engineering team's resource catalog links the upstream scanners as references.

The in-app scanner does not install third-party tools or execute the target. Selected text is sent to the configured OpenCrew server for the scan and processed in memory. Full source files are not persisted; the returned report contains bounded evidence excerpts passed through OpenCrew's secret-redaction patterns, while the persistent audit entry keeps scan metadata and finding titles rather than source text. It does not invoke external LLM/cloud analysis. Its verdict is scoped to the supplied files, and omitted or unsupported files keep the result cautious.

## What was inspected

| Source | Relevant design points used |
| --- | --- |
| [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector), its [`skill-inspector` SKILL.md](https://github.com/NVIDIA/SkillSpector/blob/main/skills/skill-inspector/SKILL.md), and [NVIDIA scanning guide](https://docs.nvidia.com/skills/scanning-agent-skills) | Scans skills and plugin `skills/` folders; static analysis is the default and semantic/LLM analysis is optional. Supports machine and human-readable reporting. The upstream `skill-inspector` playbook requires the exact install artifact, read-only review, and a source-aware verdict. Scanner results are a release input, not a safety guarantee; plugin hooks, commands, and subagents need separate review. The guide describes installation in an isolated Python virtual environment. |
| [Cisco AI Defense Skill Scanner](https://github.com/cisco-ai-defense/skill-scanner) | Scans local skill packages, not remote MCP endpoints. It uses layered analysis (static, bytecode, pipeline and correlation, with optional behavioral, LLM and external analyzers), policy/output modes, CI/SARIF support, and an explicit best-effort limitation. Correlated indicators are leads for source review, not proof of execution or data flow. |
| [Craft Anything](https://github.com/storytold/craft-anything) | The inspected agent guidance emphasizes an evidence-first Study → Build → Check workflow, recorded hypotheses, consent for execution, and explicit confidence/coverage. Its Clean room mode is a product scope choice, not an operating-system sandbox. |
| [REA](https://github.com/morluto/rea) | The inspected skill and evidence guide distinguish observed facts, derived facts, inferences, provenance, coverage, limitations, and residual unknowns. REA is for authorized shipped-artifact/runtime questions, not ordinary source-tree inspection; its setup or package commands are not run automatically. |

The source repositories and documentation were inspected read-only. Their scanners and tools were **not** installed, vendored, or executed, and no new third-party dependency was added. The OpenCrew skill is original guidance that adapts the evidence and review principles above; it does not claim parity with either upstream scanner.

## OpenCrew implementation

- `packages/core/src/security-skills.ts` defines the built-in skill and its reference sites.
- `packages/core/src/engineering-roles.ts` assigns it to Sentinel Audit and adds it to that role's pre-install review workflow.
- `packages/core/src/team-catalog.ts` exposes NVIDIA SkillSpector and Cisco Skill Scanner as optional online resources for the Software Engineering team. Neither resource auto-installs a tool.
- `apps/web/src/views/SecurityView.tsx` provides the in-app folder/file picker, coverage/omission display, findings, and verdict UI. It excludes known binary/archive formats and generated/dependency directories instead of executing or unpacking them.
- `packages/core/src/skill-bundle-scan.ts` provides bounded per-file heuristic checks and cross-file sensitive-source/network-sink correlation. It accepts up to 64 text files, 256 KiB per file, and 1 MiB total. Co-occurrence is advisory and does not establish reachability, data flow, or intent.
- `security.scanSkillBundle` is the authenticated WebSocket operation; the Security MCP exposes it as `sec_scan_skill_package`. Existing `sec_scan_skill_or_mcp`, `sec_scan_prompt_injection`, and `sec_scan_skill_bundle` remain available for single manifests, prompt text, and correlation-only checks.
- The report returns a SHA-256 fingerprint, per-file findings, counts, indicators, omitted-file count, and explicit limitations. It does not persist file contents, install scanners, invoke remote analyzers, or prove a package safe.

## Use and triage

1. Review the exact artifact the user intends to install, including the immutable tag/commit or exact registry/archive version and the installed subset. A mutable branch or unpinned URL stays `CAUTION` until the version is resolved.
2. Inventory manifests, triggers, permissions, scripts, dependency/lock files, hidden files, referenced resources, hooks, subagents, MCP definitions, and generated text. Record files that are missing, unsupported, too large, or not covered.
3. Run `sec_scan_skill_package` or the in-app Security scanner on the exact supplied text files. Read the source around important findings and trace sensitive sources to reachable sinks. The scanner only sees submitted UTF-8 text; ZIP/binary, omitted, oversized, generated, or unsupported files are not inspected, and its correlation is heuristic.
4. If an upstream scanner is already installed and the user authorizes its invocation, check its version and current CLI help and choose static-only settings by default. NVIDIA documents `skillspector scan <target> --no-llm`; Cisco's documented core scan does not require enabling its optional LLM judge. Do not enable LLM, cloud, VirusTotal, or other external analyzers without explaining what data may leave the machine and receiving consent. If a scanner is absent, continue manually and state that it did not run; do not install it silently.
5. Use `APPROVE`, `CAUTION`, or `REJECT` with evidence, file/line, severity, confidence, version/scope, and residual unknowns. `APPROVE` means only that no known blocking findings remain in the inspected scope; it is not a guarantee of safety. Missing or partial analysis cannot receive an unconditional approval.
6. Treat dynamic execution or reverse engineering as a separate, opt-in step. For an authorized target, use an already available, fail-closed sandbox with no credentials and no network by default. If REA or Craft Anything is needed, inspect its live tool schemas and preserve its evidence and limitations. Do not install or run `rea setup`, `npx`, or Craft Anything setup automatically.

## Upstream installation references

The NVIDIA guide's installation procedure uses a Python virtual environment and installs from the SkillSpector repository; its repository README also documents package-install options. Cisco's repository documents `uv`/`pip` installation. These are upstream instructions, **not** commands executed by OpenCrew or by this change. Before using either scanner, select a reviewed release/commit, consult that version's official installation guidance and supported runtime requirements, and review the applicable license and data-sharing behavior. Do not treat an unpinned default branch or a successful install as a security review.

## Licenses and attribution

The upstream repository pages identify NVIDIA SkillSpector and Cisco AI Defense Skill Scanner as Apache-2.0, Craft Anything as MIT OR Apache-2.0, and REA as MIT. OpenCrew links to these projects as references; it does not include their source code. Re-check each project's license at the specific release before redistributing or integrating code.
