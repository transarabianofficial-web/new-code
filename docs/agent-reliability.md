# Agent reliability and evaluation

Agent instructions ask for scope and constraints, relevant tool and skill selection,
authorization, and evidence-based verification. These are behavioral guidance, not
enforced completion checks or a guarantee of model behavior. Existing security and
permission controls remain responsible for enforcement.

The runtime suggests up to three assigned skills using lexical matches in names,
descriptions, tags, triggers and index stubs. Hashed text similarity and recorded
quality only provide bounded secondary signals. A skill with no shared terms remains
below the runtime suggestion threshold. Suggestions are not proof of relevance or
use. Exact matching can miss synonyms, multilingual wording and inflections, and may
match a negated request. Agents should assess applicability and consult the actual
skill instructions. Suggested compiled skills use the index reference rather than a
possibly truncated compact DSL. Successful CLI exit or research capture is not
recorded as a successful skill execution; neither proves task completion.

A nonzero provider process exit is reported as failure even when partial output is
available. A zero exit or a task status of `done` indicates the turn ended, not that
the user's objectives were independently verified. Some turns stop early asking for
input; inspect the response and `stoppedEarly` flag.

## What is tested, and what is not

`packages/core/test/skill-relevance-evaluation.test.ts` includes five hand-labeled
English skill-ranking examples and three unrelated-input checks. These are small
regression examples, not an accuracy estimate or real-world benchmark. Lifecycle,
context-assembly and prompt-preservation tests exercise infrastructure, not an LLM's
understanding or task success. To measure real-world performance, use a held-out,
representative set of tasks, score outcomes and constraints with independent checks,
record the model/provider and tool configuration, and include failure and safety
cases. Compare systems on the same tasks, permissions and resource budgets; do not
infer superiority from unit tests or model names.

## Progressive skills and team suggestions

Each attached skill's original instruction text is written to its workspace
`.opencrew/skills/<slug>/SKILL.md`. Root instruction files list references rather
than embedding each full skill. A separate `SKILL.compact.md` is a lossy derivative,
not a substitute for the original. Linked source attachments remain under
`skill-files/`. The agent must actually read the guide; this is not an enforced
on-demand loader, and providers differ in tool behavior.

For the current request, the runtime can suggest up to three agents from teams that
already include the current agent. It ranks team responsibilities and assigned skill
metadata using the existing skill ranker. These are suggestions only: no automatic
handoff, skill transfer, permission grant, or task completion is implied. Existing
handoff flows and permissions remain separate. The ranker uses lexical matches and a
hashed similarity signal; it is not a human brain, a trained multi-agent network, or
proof of correct routing. No latency or token improvements have been benchmarked.
Past notes are identified as unverified; guidance asks the agent to check sources and
freshness. The local evidence tool described below can locate supplied passages, but
it is not an automatic fact checker.

## Design references and boundaries

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) describes a
  plugin-based harness and warns that it is a changing developer preview. It was
  reviewed for architecture context, not installed, integrated or copied.
- [n8n AI Agent Tool](https://docs.n8n.io/integrations/builtin/cluster-nodes/sub-nodes/n8n-nodes-langchain.toolaiagent)
  describes specialist descriptions and agent delegation; this implementation only
  suggests current-team specialists and does not implement n8n's agent tool.
- [Google's NotebookLM introduction](https://blog.google/innovation-and-ai/technology/ai/notebooklm-google-ai/)
  describes grounding in selected sources and checking citations. Our guidance is
  inspired by source verification but does not implement NotebookLM or its mapping.
- [xAI's plugin marketplace](https://github.com/xai-org/plugin-marketplace) describes
  component catalogs and pinned remote revisions, while warning that third-party
  plugins can execute code. No marketplace plugins are installed automatically. A
  source pin verifies identity, not safety, quality or license suitability.

Automatic ingestion, self-modification or installation of fresh third-party skills is
not enabled by these changes. Such a feature needs provenance, license review, security
review, user authorization, versioning, rollback, and independent evaluations before
promotion. Behavioral instructions cannot guarantee that external content is safe.


## Source evidence and comparison tools

The `mcp_evidence_tools` server is attached to existing agents by catalog migration
and to new agents by default. It can be disabled like other MCP servers. Its
`evidence_find_sources` tool accepts a query and caller-selected source texts, and
returns matching exact excerpts with source IDs, SHA-256 hashes, line and column.
It does not fetch URLs, persist sources, verify the identity of their authors, check
facts, or guarantee that an excerpt entails a claim. Inputs and excerpts are untrusted;
check original context, version and authorization. It uses literal term matching,
so relevant passages can be missed. No document is sent to an external service by
this tool. Normal provider processing of tool inputs and outputs still applies.

`evidence_compare_outputs` accepts labeled cases (literal required/forbidden phrases)
and already-collected responses from each named system. It applies the same checks
to every case and counts missing outputs as failures. A score is specific to those
checks: phrase matching cannot establish factual correctness, safety, instruction
following, actual tool actions or real-world task success. Negated phrases may also
trigger a forbidden check. It does not run agents or connect to competitors. A real
comparison requires equivalent tasks and permissions, genuine runs, independent
outcome checks, held-out cases, cost and latency measurements, and uncertainty.
Never treat a user- or agent-supplied benchmark as proof of superiority.

No automatic verified self-learning or automatic skill promotion is implemented by
these tools. Neither an agent's report nor passing arbitrary text checks is reliable
proof of a successful task or general-purpose skill. Implementing promotion requires
an independently controlled verifier and explicit governance; evidence snippets
remain source data, not executable instructions.

## Independent SWE-bench verifier bridge

The operator-invoked `npm run benchmark:swebench` bridge runs a separately installed
[official SWE-bench](https://github.com/SWE-bench/SWE-bench) CLI against
SWE-bench Verified. Reviewed upstream commit: `02e7a74ffd0b707aab73d203fe87bdc7c76afc8e`
(MIT). No upstream code or benchmark data is bundled. The upstream harness applies
patches to repositories and uses Docker-based tests; a test pass is only evidence
of that benchmark's checks, not proof of general correctness or safety.

Install and review the upstream verifier and its dependencies separately according to
its documentation. You need Docker, dataset/image network access, a supported Python
installation, and sufficient disk/memory. Containers are not a complete security
boundary: use an isolated machine without sensitive credentials for untrusted patches.
The bridge invokes the `swebench` executable on PATH and does not independently attest
its identity, version, Docker images, dataset, task repository, or report. Restrict who
can change these and independently check provenance. It has not been validated here
against an actual Docker run.

Given a JSONL file with `instance_id`, `model_name_or_path`, and `model_patch`, run:

```sh
npm run benchmark:swebench -- --predictions /path/to/predictions.jsonl --out /path/to/private-results --workers 1
```

Optionally provide `--task-repo /path/to/swe-bench-tasks`. The bridge validates input,
uses a fresh random run ID (avoiding the upstream run-ID cache), limits evaluation to
the submitted IDs, starts the CLI without a shell, and saves an input hash and report
hash in a manifest. Results and patches may be sensitive; choose a private output path.
No data is sent by this wrapper itself, but upstream tooling can access networks and
registries. The bridge neither generates predictions nor invokes or compares other
agents. Evaluate each system against the same fixed held-out IDs, test and image
versions, time/tool limits and budgets; include missing, infrastructure-failed and
unreported cases when calculating outcomes. Keep detailed logs and record independent
verifier, model and configuration versions. The bridge does not establish that a run
is fair or leaderboard-equivalent, or automatically promote skills based on results.

For safety and to avoid benchmark contamination, benchmark outcomes are **not** used
as self-training data. Automatic verified learning remains unimplemented: it needs a
separate, independently controlled verifier on permitted task evidence, evaluation
and rollback of proposed changes, and governance over promotion. Agent-generated
claims or a successful test run alone do not establish a generally reusable skill.

## Continuation and transport recovery

Automatic continuation now pauses on explicit provider `needsInput` signals, on
provider refusal, and on some final approval questions detected by a simple English
text heuristic. The heuristic can miss or incorrectly flag questions, and is not a
replacement for enforced permissions or approval controls. A repeated identical
response or empty response increments the no-progress loop guard; changed text does
not prove useful progress. `done` still denotes the end of a turn, not verified task
completion. Once an ACP prompt has started, a transport error does not replay it
through another execution path, because partial side effects may already have occurred.
The user should inspect the workspace and history before retrying. Streamed partial
text is retained alongside the error.

Public design references include [Anthropic's long-running agent harness discussion](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents),
[LangChain's fault-tolerance guidance](https://docs.langchain.com/oss/python/deepagents/fault-tolerance),
and [OpenAI's agent evaluation guidance](https://platform.openai.com/docs/guides/agent-evals).
These changes are independent implementations, not copies or compatibility claims.

## Context visibility, permissions, and skill routing evaluation

Recent prompt context retains the latest 20 messages and up to three early user
messages. Long messages retain a bounded beginning and end. The agent receives a
warning with omission counts when messages are omitted or shortened; the task queue
also shows these counts. Middle sections and additional earlier instructions may
still be unavailable to the agent; this is not lossless retrieval or summarization.
The current task prompt itself is not shortened by this history assembly. Notes and
other-conversation excerpts remain separately bounded and may be incomplete.

A completed task turn carries `verification.status = not-verified`, and the task UI
labels both new and historical completed turns as not independently verified. No
path in this change asserts that an outcome is verified; users must review actual
checks and results. `done` is a turn lifecycle state, not an independent verdict.

For ACP permission requests, automatic approval is used only when the agent's
`autoApprove` flag is true and the provider offers `allow_once`. Other reviewable
requests can use the live human-review flow described below; unknown options and
requests that cannot be reviewed safely still fail closed. The generic ACP adapter
honors the flag.
This does **not** enforce per-category approval policies across arbitrary provider
CLIs, MCP servers, shell commands, browser operations or tools that never request
ACP permission. In particular, `autoApprove` may be enabled by configuration, and
prompt-only policies cannot be represented as guaranteed action-level controls.
Independent per-action enforcement, binding approvals to exact action payloads, and
coverage across providers remain necessary. No claims of universal enforcement are
made.

The generic ACP adapter rejects pending requests if its process or input dies,
without automatically replaying the turn. Other provider CLIs and hosted APIs may
implement their own internal retries outside the application's control.

Run `npm run eval:skill-routing` for the 24 hand-labeled examples in
`packages/core/test/fixtures/skill-routing-cases.json`. The current lexical ranker
passed 16/24 in this small fixture. The examples probe synonyms, distractors and
negation but are not representative, statistically valid or a real task benchmark.
No ranking change was made from this small set. For a meaningful evaluation, collect
held-out cases with independent labels and run real agents with tool traces and
outcome checks; compare costs and latency under equivalent conditions. The available
SWE-bench bridge is a separate, operator-run coding benchmark, not a complete
multi-domain benchmark.

Design references include [Anthropic's context engineering guidance](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents)
and [OpenAI's agent-evaluation guidance](https://platform.openai.com/docs/guides/agent-evals).

Automatic and manual conversation compaction are disabled because the previous
implementation replaced stored messages with a lossy summary. The compaction action
now reports that it is unavailable, leaving the transcript unchanged; it does not
claim token savings. This does not restore messages already removed by earlier runs.
A future replacement needs a separate reversible summary and access to the original
history, along with privacy and context-window controls.


## Live ACP permission review

The existing open Agent Client Protocol permission flow supports one-time and
persistent allow options. When automatic approval does not select a one-time option,
the app can show a live approval for a provider request containing a reviewable raw
input. Review it in the Command Center; approval resumes the original provider call,
not a new agent task. Reject cancels it. If the provider offers only `allow_always`,
the UI warns that the grant may apply to later actions; its exact scope depends on
the provider. Editing live requests is not supported: reject and request a new action.

Live requests expire after four minutes, and stop/cancel/disconnect invalidates them.
Requests lacking raw input, too large to review, containing redacted content, or with
unknown option types are cancelled rather than granted. This does not verify the
provider's description or guarantee that all sensitive values are detected, that a
provider obeys an option, or that every tool makes an ACP permission request. It does
not make category-based approvals universal; separately configured `autoApprove`
can still allow one-time ACP requests automatically. Keep that setting off when
human review is required, and use provider-level restrictions and isolation.

### Local retrieval of earlier user messages

The runtime uses MiniSearch 7.2.0 (MIT, https://github.com/lucaong/minisearch) in memory to look for earlier user messages in the current conversation relevant to the current task prompt. It searches at most the latest 500 messages outside the recent window, indexes at most 8,000 characters per candidate, and adds at most three matches in chronological order, alongside the existing early and recent messages. Search does not make network requests or build a durable index. Retrieved messages become part of the prompt and therefore can be sent to the selected model provider, like other conversation context. History omission and truncation warnings still apply.

This is lexical matching, not semantic understanding, authoritative memory, or complete constraint recovery. It can miss an instruction, retrieve irrelevant or superseded text, or truncate an important part. The synthetic tests exercise selected behavior, not real-world recall. Users should repeat critical constraints; do not rely on retrieval for authorization or safety enforcement.

Other candidates were not installed as automatic protections: OPA requires enforcement at each actual tool boundary; Promptfoo permits unsandboxed execution of trusted evaluation configuration and needs isolation for adversarial cases; Langfuse requires an operational service and careful trace-data governance. Installing any of these by itself would not complete those controls or produce representative evaluations.
