export function normalizeTokens(tokens?: string[], maxTokens = 8): string[] {
  return Array.from(
    new Set((tokens ?? []).map((t) => t.trim()).filter(Boolean)),
  ).slice(0, maxTokens);
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}
