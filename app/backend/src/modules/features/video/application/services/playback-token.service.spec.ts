import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { PlaybackTokenService } from './playback-token.service';

describe('PlaybackTokenService', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const makeService = (secret = 'test-secret') =>
    new PlaybackTokenService({
      get: (key: string) => {
        if (key === 'PLAYBACK_TOKEN_SECRET') return secret;
        if (key === 'PLAYBACK_TOKEN_TTL_SECONDS') return 3600;
        return undefined;
      },
    } as unknown as ConfigService);

  it('issues and verifies a valid token for matching videoId', () => {
    const svc = makeService();
    const token = svc.issueToken('vid-1', 'user-1', 600);

    expect(svc.verifyToken(token, 'vid-1')).toBe('user-1');
  });

  it('rejects token when expectedVideoId does not match', () => {
    const svc = makeService();
    const token = svc.issueToken('vid-1', 'user-1', 600);

    expect(svc.verifyToken(token, 'vid-2')).toBeNull();
  });

  it('rejects tampered token signature or payload', () => {
    const svc = makeService();
    const token = svc.issueToken('vid-1', 'user-1', 600);
    const [payload, sig] = token.split('.');

    const tamperedPayload = Buffer.from(
      JSON.stringify({
        typ: 'hls_playback',
        vid: 'vid-1',
        uid: 'admin',
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ).toString('base64url');

    expect(svc.verifyToken(`${tamperedPayload}.${sig}`, 'vid-1')).toBeNull();
    expect(svc.verifyToken(`${payload}.invalid-sig`, 'vid-1')).toBeNull();
    expect(svc.verifyToken('malformed-token', 'vid-1')).toBeNull();
  });

  it('rejects expired tokens', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T12:00:00.000Z'));

    const svc = makeService();
    const token = svc.issueToken('vid-1', 'user-1', 60);

    vi.advanceTimersByTime(61 * 1000);
    expect(svc.verifyToken(token, 'vid-1')).toBeNull();
  });

  it('rejects tokens signed with a different secret', () => {
    const svcA = makeService('secret-a');
    const svcB = makeService('secret-b');
    const token = svcA.issueToken('vid-1', 'user-1', 600);

    expect(svcB.verifyToken(token, 'vid-1')).toBeNull();
  });
});
