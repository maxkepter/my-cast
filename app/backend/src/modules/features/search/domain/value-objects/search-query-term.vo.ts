import { createHash } from 'node:crypto';

export class SearchQueryTerm {
  private constructor(
    public readonly raw: string,
    public readonly normalized: string,
    public readonly handleNormalized: string,
    public readonly tokens: string[],
    public readonly cacheKey: string,
  ) {}

  static from(input: string): SearchQueryTerm {
    const raw = (input ?? '').trim().replace(/\s+/g, ' ');
    const normalized = raw.toLowerCase();
    const handleNormalized = normalized.replace(/^@+/, '');

    const rawTokens = normalized
      .split(' ')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const tokens = Array.from(new Set(rawTokens)).slice(0, 8);

    const cacheKey = normalized
      ? createHash('sha256').update(normalized).digest('hex').slice(0, 24)
      : 'empty';

    return new SearchQueryTerm(
      raw,
      normalized,
      handleNormalized,
      tokens,
      cacheKey,
    );
  }
}
