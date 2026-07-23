import type { BrowserInteraction, NetworkRecord } from "../types.js";

export interface CorrelatedInteraction {
  interaction: BrowserInteraction;
  networkWindowMs: number;
  relatedRequestIds: string[];
}

/**
 * Correlates each UI interaction with the network requests that fired within a
 * short window afterwards, so an automation author can see which button
 * triggers which endpoint. Uses only timestamps and structural records.
 */
export function correlateInteractions(
  interactions: BrowserInteraction[],
  network: NetworkRecord[],
  windowMs = 2500,
): CorrelatedInteraction[] {
  const requests = network
    .filter((r) => r.phase === "request")
    .map((r) => ({ id: r.id, requestId: r.requestId, t: Date.parse(r.timestamp) }))
    .sort((a, b) => a.t - b.t);

  return interactions.map((interaction) => {
    const t0 = Date.parse(interaction.timestamp);
    const related = requests
      .filter((r) => r.t >= t0 && r.t <= t0 + windowMs)
      .map((r) => r.requestId);
    return {
      interaction,
      networkWindowMs: windowMs,
      relatedRequestIds: [...new Set(related)].slice(0, 25),
    };
  });
}
