import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Workflow } from "@opencrew/contracts";
import { Store } from "../src/store";
import { AgentRuntime } from "../src/runtime";
import { BOT_MARKETPLACE_TEMPLATES, designBotWithArchitect } from "../src/grok-bot-parity";
import { dispatch } from "../../../apps/server/src/server";

test("architect never silently converts weekly or ambiguous requests to daily runs", () => {
  for (const description of ["Audit weekly at 09:00", "Check every Monday at 09:00", "Send every morning", "Run at 17:30", "Check weekdays at 16:30", "Run daily at 25:00", "Review daily at 7:30 pm", "Review daily at 17:30 UTC", "Review daily at 09:00 or 17:00"]) {
    assert.equal(designBotWithArchitect({ description }).recommendedSchedule, undefined, description);
  }
  assert.equal(designBotWithArchitect({ description: "Review daily at 17:30" }).recommendedSchedule, "17:30");
  assert.equal(designBotWithArchitect({ description: "Review every hour" }).recommendedSchedule, "@every 1h");
  for (const id of ["tpl_dr_eggbot", "tpl_followup_guardian"]) {
    const template = BOT_MARKETPLACE_TEMPLATES.find(t => t.id === id);
    if (template?.starterRoutine) assert.equal(template.starterRoutine.triggerKind, "manual");
  }
  const weekly = BOT_MARKETPLACE_TEMPLATES.find(t => t.id === "tpl_dr_eggbot")!;
  assert.equal(weekly.starterRoutine?.triggerKind, "manual");
  const weekday = BOT_MARKETPLACE_TEMPLATES.find(t => t.starterRoutine?.name === "Daily Dropped-Loop Sweep")!;
  assert.equal(weekday.starterRoutine?.triggerKind, "manual");
});

test("hired starter routines are disabled unless explicitly enabled", async () => {
  const dir = await mkdtemp(join(tmpdir(), "marketplace-scheduling-"));
  const store = new Store(join(dir, "db.json")); await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  const runtime = new AgentRuntime(store);
  const deps = { store, runtime } as unknown as Parameters<typeof dispatch>[1];
  const template = BOT_MARKETPLACE_TEMPLATES.find(t => t.starterRoutine?.triggerKind === "schedule")!;
  assert.ok(template);
  const hired = await dispatch({ type: "marketplace.install", templateId: template.id }, deps) as { starterWorkflow: Workflow };
  assert.equal(hired.starterWorkflow.enabled, false);
  const optedIn = await dispatch({ type: "marketplace.install", templateId: template.id, startStarterRoutine: true }, deps) as { starterWorkflow: Workflow };
  assert.equal(optedIn.starterWorkflow.enabled, true);
  const designed = await dispatch({ type: "architect.designBot", description: "Review daily at 17:30", createNow: true }, deps) as { starterWorkflow: Workflow };
  assert.equal(designed.starterWorkflow.schedule, "17:30");
  assert.equal(designed.starterWorkflow.enabled, false);
  const enabled = await dispatch({ type: "architect.designBot", description: "Review every hour", createNow: true, startStarterRoutine: true }, deps) as { starterWorkflow: Workflow };
  assert.equal(enabled.starterWorkflow.schedule, "@every 1h"); assert.equal(enabled.starterWorkflow.enabled, true);
  const unsupported = await dispatch({ type: "architect.designBot", description: "Review weekly at 09:00", createNow: true, startStarterRoutine: true }, deps) as { starterWorkflow?: Workflow };
  assert.equal(unsupported.starterWorkflow, undefined);
});
