import assert from "node:assert/strict";
import test from "node:test";
import type { Agent, AgentTeam, Skill } from "@opencrew/contracts";
import { SkillNeuralEngine } from "../src/skill-neural-engine";
import { suggestTeamSpecialists } from "../src/specialist-routing";

const agent = (id: string, role: string, skills: string[] = []) => ({ id, name: id, role, skills }) as Agent;
const member = (agentId: string, responsibility: string) => ({ agentId, responsibility, teamRole: "specialist", connectors: [], focusSkillIds: [] });
const team = (name: string, members: ReturnType<typeof member>[]) => ({ name, members }) as unknown as AgentTeam;
const skills: Skill[] = [{ id: "sql", name: "SQL analytics", description: "Write database queries", tags: ["database"], instructions: "", targets: [], builtin: false }];

test("specialist suggestions use skills and stay inside shared teams", () => {
  const agents = [agent("self", "Engineer"), agent("data", "Analyst", ["sql"]), agent("design", "Illustrator"), agent("outsider", "SQL Developer", ["sql"])];
  const teams = [team("Engineering", [member("self", "Build software"), member("data", "Analyze metrics"), member("design", "Design images")]), team("Other", [member("outsider", "SQL queries")])];
  const found = suggestTeamSpecialists("Investigate SQL database queries", "self", teams, agents, skills, new SkillNeuralEngine());
  assert.equal(found[0]?.agent.id, "data");
  assert.ok(!found.some((entry) => entry.agent.id === "self" || entry.agent.id === "outsider"));
  assert.ok(found.length <= 3);
  assert.deepEqual(suggestTeamSpecialists("Compose a haiku", "self", teams, agents, skills, new SkillNeuralEngine()), []);
  assert.deepEqual(suggestTeamSpecialists("Investigate SQL database queries", "missing", teams, agents, skills, new SkillNeuralEngine()), []);
});
