export function resolveThreadAgentId(availableAgentIds: readonly string[], selectedAgentId: string): string {
  return availableAgentIds.includes(selectedAgentId) ? selectedAgentId : availableAgentIds[0] ?? "";
}

export function makeThreadCreateRequest(agentId: string, text: string) {
  return { type: "thread.create" as const, agentId, text };
}
