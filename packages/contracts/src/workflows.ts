import type { WorkflowStepKind } from "./domain";

export interface WorkflowTemplateStep {
  kind: WorkflowStepKind;
  title: string;
  prompt?: string;
  condition?: string;
  delayMinutes?: number;
}

/** Editable, executable starter flows. Each node maps to a WorkflowStep the engine runs. */
export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** Daily HH:MM or @every Nm/h; schedules are paused when a template is first added. */
  schedule?: string;
  steps: readonly WorkflowTemplateStep[];
}

export const WORKFLOW_TEMPLATES = [
  {
    id: "daily-team-standup",
    name: "Daily team stand-up",
    description: "Collect verified work signals, then write a concise progress, blockers, and next-steps brief every morning.",
    icon: "🧭",
    schedule: "09:00",
    steps: [
      {
        kind: "agent",
        title: "Collect work evidence",
        prompt: "Review recent repository activity, OpenCrew tasks, and any connected project sources available to you. Summarize completed work, active work, blockers, and next steps. Cite the evidence you actually saw; explicitly mark unavailable sources and never invent status.",
      },
      {
        kind: "agent",
        title: "Write the stand-up brief",
        prompt: "Turn the preceding evidence into a scannable daily stand-up with Progress, Blockers, and Next steps. Save it as standup.md in the workspace and include the date. Keep unknowns visible.",
      },
    ],
  },
  {
    id: "github-issue-triage",
    name: "GitHub issue triage",
    description: "Investigate an issue, prepare a reproducible triage note and draft a reply; require approval before posting or changing labels.",
    icon: "🐛",
    schedule: undefined,
    steps: [
      {
        kind: "agent",
        title: "Inspect the issue and reproduce",
        prompt: "Use the issue URL or identifier from the workflow request and any configured GitHub tools. Inspect the report, relevant repository files, and available tests. Record a concise summary, reproduction steps, likely root cause, and evidence. Do not change the issue or repository yet; say clearly when access or evidence is missing.",
      },
      {
        kind: "agent",
        title: "Draft the maintainer response",
        prompt: "Using the investigation, propose a severity, suitable labels, and a kind, concise maintainer reply. Separate confirmed facts from hypotheses and save the draft as issue-triage.md. Do not post it or apply labels.",
      },
      {
        kind: "approval",
        title: "Approve posting the reply and labels?",
      },
      {
        kind: "agent",
        title: "Apply the approved triage",
        prompt: "Proceed only with the exact response and labels approved by the human. If an authorized GitHub tool is connected, apply them and report what changed. Otherwise leave issue-triage.md ready to copy. Never make additional changes beyond the approval.",
      },
    ],
  },
  {
    id: "pull-request-quality-gate",
    name: "Pull request quality gate",
    description: "Review the current diff, run relevant checks, pause for a human ship decision, then prepare release notes.",
    icon: "🛡️",
    schedule: undefined,
    steps: [
      {
        kind: "agent",
        title: "Review the diff and run checks",
        prompt: "Inspect the current branch diff, look for correctness, security, and regression risks, and run the relevant available tests or checks. Report findings with file/line evidence and test results. Do not merge, push, or publish anything.",
      },
      {
        kind: "approval",
        title: "Approve the ship decision?",
      },
      {
        kind: "agent",
        title: "Prepare the approved release handoff",
        prompt: "After human approval, write a concise release handoff containing the change summary, actual checks run, known limitations, and rollback notes. Do not merge or publish unless the human explicitly approved that exact action and an authorized integration is available.",
      },
    ],
  },
  {
    id: "support-escalation",
    name: "Support escalation and reply",
    description: "Classify a support request, draft a reply, and route urgent cases only after an approval gate.",
    icon: "🎧",
    schedule: undefined,
    steps: [
      {
        kind: "agent",
        title: "Classify and draft the response",
        prompt: "Review the support request supplied with this workflow and any connected ticket context. Start your output with exactly ESCALATE when it is urgent, safety-related, security-sensitive, or needs a human; otherwise start with ROUTINE. Then explain the classification, cite the available evidence, and draft a helpful reply without exposing secrets or making promises you cannot verify.",
      },
      {
        kind: "condition",
        title: "Route urgent cases for human review",
        condition: "^ESCALATE\\b",
      },
      {
        kind: "approval",
        title: "Approve the support escalation?",
      },
      {
        kind: "agent",
        title: "Prepare the approved handoff",
        prompt: "After approval, prepare the exact escalation and customer reply. Use a connected support tool only if one is configured and the approved action is clear; otherwise save a handoff note in support-escalation.md. Do not send an unapproved message.",
      },
    ],
  },
  {
    id: "competitor-change-watch",
    name: "Competitor and price change watch",
    description: "Check configured product or competitor pages every six hours and prepare an alert only when a meaningful change is found.",
    icon: "🏷️",
    schedule: "@every 6h",
    steps: [
      {
        kind: "agent",
        title: "Check the configured pages",
        prompt: "Inspect only the product or competitor URLs configured in this workflow or supplied in its request using available browser/search tools. Compare with any prior notes available in the workspace. Start with exactly CHANGE when you can verify a price, availability, or product-positioning change; otherwise start with NO_CHANGE. Include URLs, observed values, retrieval time, and uncertainty. Never invent a baseline.",
      },
      {
        kind: "condition",
        title: "Continue only when a change is verified",
        condition: "^CHANGE\\b",
      },
      {
        kind: "agent",
        title: "Write the change alert",
        prompt: "Create a concise, sourced alert from the verified change above. Include the old and new values only when both were observed, link the page, and note what could not be verified. Save the result as market-watch.md; do not purchase or contact anyone.",
      },
    ],
  },
  {
    id: "incident-response-brief",
    name: "Incident response brief",
    description: "Review available operational signals hourly, and create a human-reviewed incident handoff when a real incident is evidenced.",
    icon: "🚨",
    schedule: "@every 1h",
    steps: [
      {
        kind: "agent",
        title: "Check available operational signals",
        prompt: "Inspect only logs, alerts, monitoring sources, or incident notes that are actually available through the workspace or configured integrations. Start with exactly INCIDENT when there is concrete evidence of a current outage, data-loss, or security incident; otherwise start with CLEAR. Include source, timestamp, impact, and unknowns. If no monitoring integration is connected, say that and do not infer that the system is healthy.",
      },
      {
        kind: "condition",
        title: "Open a response only for evidenced incidents",
        condition: "^INCIDENT\\b",
      },
      {
        kind: "approval",
        title: "Approve the incident response handoff?",
      },
      {
        kind: "agent",
        title: "Prepare the approved incident handoff",
        prompt: "After approval, prepare an incident timeline, verified impact, immediate safe next steps, and owner checklist in incident-brief.md. Do not execute destructive remediation, notify customers, or publish externally without separate explicit approval.",
      },
    ],
  },
  {
    id: "customer-feedback-digest",
    name: "Customer feedback digest",
    description: "Gather recent feedback from configured sources, identify recurring themes, and prepare a reviewed daily digest.",
    icon: "💬",
    schedule: "08:00",
    steps: [
      {
        kind: "agent",
        title: "Gather recent feedback",
        prompt: "Read recent feedback only from sources available in the workspace or configured integrations. Group by theme, include representative redacted examples and source links, and distinguish counts you measured from qualitative impressions. If no source is connected, report that instead of fabricating feedback.",
      },
      {
        kind: "agent",
        title: "Draft the feedback digest",
        prompt: "Write a daily digest with recurring themes, notable changes, customer impact, and suggested follow-up. Include source links and uncertainty, redact personal data, and save as customer-feedback-digest.md. Do not reply to customers or update tickets.",
      },
      {
        kind: "approval",
        title: "Review before sharing the digest?",
      },
    ],
  },
  {
    id: "research-decision-brief",
    name: "Research decision brief",
    description: "Gather evidence for a decision, then synthesize a sourced recommendation with caveats for review.",
    icon: "🔎",
    schedule: undefined,
    steps: [
      {
        kind: "agent",
        title: "Gather decision-relevant evidence",
        prompt: "Research the decision question supplied with this workflow using available browser/search tools and any provided source material. Keep source URLs, dates, and short supporting excerpts. Separate verified facts from assumptions and do not use a source you could not access.",
      },
      {
        kind: "agent",
        title: "Write the decision brief",
        prompt: "Synthesize the collected evidence into a brief with the decision question, options, evidence, trade-offs, recommendation, confidence, and open questions. Cite each substantive claim with its source URL and save as decision-brief.md.",
      },
      {
        kind: "approval",
        title: "Approve the recommendation for handoff?",
      },
    ],
  },
  {
    id: "content-repurpose-pack",
    name: "Content repurposing pack",
    description: "Turn a source article or product update into reviewable channel-specific drafts before anything is published.",
    icon: "✍️",
    schedule: undefined,
    steps: [
      {
        kind: "agent",
        title: "Extract the source message",
        prompt: "Read the article, announcement, or notes supplied with the workflow. Identify the audience, core facts, key claims, approved brand language if available, and any claims needing verification. Keep a source link and do not invent product details.",
      },
      {
        kind: "agent",
        title: "Create channel-ready drafts",
        prompt: "Create distinct short-form drafts for the channels requested in the workflow prompt. Preserve verified facts, adapt length and tone per channel, flag unverified claims, and save the drafts in content-pack.md. Do not publish or schedule posts.",
      },
      {
        kind: "approval",
        title: "Approve drafts before publishing?",
      },
      {
        kind: "agent",
        title: "Prepare the approved content handoff",
        prompt: "After approval, prepare the exact approved drafts for handoff. Only use a connected publishing tool when configured and the human approved that specific destination and action; otherwise leave the content-pack.md ready for manual publishing.",
      },
    ],
  },
] as const satisfies readonly WorkflowTemplate[];

export type WorkflowTemplateId = (typeof WORKFLOW_TEMPLATES)[number]["id"];
