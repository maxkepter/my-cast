import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

interface PlaybackTokenPayload {
  typ: 'hls_playback';
  vid: string;
  uid: string;
  exp: number;
}

const DOMAIN_PREFIX = 'playback:v1:';
const DEFAULT_TTL_SECONDS = 3600;

@Injectable()
export class PlaybackTokenService {
  private readonly signingKey: string;
  private readonly defaultTtlSeconds: number;

  constructor(@Optional() configService?: ConfigService) {
    const rawSecret =
      configService?.get<string>('PLAYBACK_TOKEN_SECRET') ||
      configService?.get<string>('JWT_SECRET') ||
      process.env.PLAYBACK_TOKEN_SECRET ||
      process.env.JWT_SECRET ||
      'mycast-dev-playback-secret';

    this.signingKey = `${DOMAIN_PREFIX}${rawSecret}`;

    const rawTtl = Number(
      configService?.get<string | number>('PLAYBACK_TOKEN_TTL_SECONDS') ??
        process.env.PLAYBACK_TOKEN_TTL_SECONDS ??
        DEFAULT_TTL_SECONDS,
    );
    this.defaultTtlSeconds =
      Number.isFinite(rawTtl) && rawTtl > 0
        ? Math.floor(rawTtl)
        : DEFAULT_TTL_SECONDS;
  }

  issueToken(
    videoId: string,
    viewerId: string,
    ttlSeconds = this.defaultTtlSeconds,
  ): string {
    const ttl =
      Number.isFinite(ttlSeconds) && ttlSeconds > 0
        ? Math.floor(ttlSeconds)
        : this.defaultTtlSeconds;
    const payload: PlaybackTokenPayload = {
      typ: 'hls_playback',
      vid: videoId,
      uid: viewerId,
      exp: Math.floor(Date.now() / 1000) + ttl,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sigB64 = createHmac('sha256', this.signingKey)
      .update(payloadB64)
      .digest('base64url');
    return `${payloadB64}.${sigB64}`;
  }

  verifyToken(token: string, expectedVideoId: string): string | null {
    if (!token || typeof token !== 'string' || !expectedVideoId) {
      return null;
    }

    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      return null;
    }
    const [payloadB64, sigB64] = parts;

    try {
      const expectedSig = createHmac('sha256', this.signingKey)
        .update(payloadB64)
        .digest();
      const actualSig = Buffer.from(sigB64, 'base64url');

      if (
        actualSig.length !== expectedSig.length ||
        !timingSafeEqual(actualSig, expectedSig)
      ) {
        return null;
      }

      const decoded = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as Partial<PlaybackTokenPayload>;

      const nowSec = Math.floor(Date.now() / 1000);
      if (
        decoded.typ !== 'hls_playback' ||
        decoded.vid !== expectedVideoId ||
        typeof decoded.uid !== 'string' ||
        decoded.uid.length === 0 ||
        typeof decoded.exp !== 'number' ||
        decoded.exp <= nowSec
      ) {
        return null;
      }

      return decoded.uid;
    } catch {
      return null;
    }
  }
}
