// The answer links of a proposal just sent, per Sadran: the composer's WhatsApp buttons read them, whether it was
// sent from the composer or in one step from the board (R23U5). Memory only - a reload drops them by design.
const sentTokens = new Map<string, Record<string, string>>();

export function rememberSentTokens(actorId: string, proposalId: string, tokens: Record<string, string> | null | undefined): void {
  if (tokens) sentTokens.set(`${actorId}:${proposalId}`, tokens);
}

export function sentTokenFor(actorId: string, proposalId: string, profileId: string): string | undefined {
  return sentTokens.get(`${actorId}:${proposalId}`)?.[profileId];
}
