import type { Agent, AgentTeam, Skill } from "@opencrew/contracts";
import { SkillNeuralEngine } from "./skill-neural-engine";

/** Advisory, team-scoped capability map. It never dispatches work or grants access. */
export function suggestTeamSpecialists(
  prompt: string,
  currentAgentId: string,
  teams: AgentTeam[],
  agents: Agent[],
  skills: Skill[],
  ranker: SkillNeuralEngine,
): { agent: Agent; teamName: string; responsibility: string }[] {
  const byAgent = new Map(agents.map((agent) => [agent.id, agent]));
  const bySkill = new Map(skills.map((skill) => [skill.id, skill]));
  const candidates = new Map<string, { agent: Agent; teamName: string; responsibility: string; skill: Skill }>();
  for (const team of teams) {
    if (!team.members.some((member) => member.agentId === currentAgentId)) continue;
    for (const member of team.members) {
      if (member.agentId === currentAgentId || candidates.has(member.agentId)) continue;
      const agent = byAgent.get(member.agentId);
      if (!agent) continue;
      const assignedSkills = agent.skills.map((id) => bySkill.get(id)).filter((skill): skill is Skill => Boolean(skill));
      candidates.set(agent.id, {
        agent, teamName: team.name, responsibility: member.responsibility,
        skill: {
          id: agent.id, name: agent.role,
          description: [member.responsibility, ...(agent.specializedTasks ?? []), ...assignedSkills.map((s) => `${s.name} ${s.description}`)].join(" "),
          tags: assignedSkills.flatMap((s) => s.tags ?? []),
          instructions: "", targets: [], builtin: false,
        },
      });
    }
  }
  return ranker.rankSkillsForPrompt(prompt, [...candidates.values()].map((c) => c.skill), 3)
    .filter((result) => result.score > 0.15)
    .map((result) => candidates.get(result.skill.id)!)
    .map(({ agent, teamName, responsibility }) => ({ agent, teamName, responsibility }));
}
