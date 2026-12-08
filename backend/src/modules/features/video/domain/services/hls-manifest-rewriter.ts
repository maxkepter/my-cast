import { Injectable, InternalServerErrorException } from '@nestjs/common';

@Injectable()
export class HlsManifestRewriter {
  rewriteMasterPlaylist(
    rawM3u8: string,
    buildVariantUrl: (rendition: string) => string,
  ): string {
    const lines = rawM3u8.split(/\r?\n/);
    return lines
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return line;
        }
        if (trimmed.startsWith('#')) {
          if (trimmed.startsWith('#EXT-X-MEDIA:')) {
            return this.rewriteUriAttribute(trimmed, (uri) =>
              buildVariantUrl(this.extractRenditionFromUri(uri)),
            );
          }
          return line;
        }
        const rendition = this.extractRenditionFromUri(trimmed);
        return buildVariantUrl(rendition);
      })
      .join('\n');
  }

  extractMediaPlaylistKeys(
    rawM3u8: string,
    resolveKey: (uri: string) => string,
  ): string[] {
    const keys = new Set<string>();
    const lines = rawM3u8.split(/\r?\n/);

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        continue;
      }
      if (trimmed.startsWith('#')) {
        const uri = this.extractUriAttribute(trimmed);
        if (uri) {
          keys.add(resolveKey(uri));
        }
        continue;
      }
      keys.add(resolveKey(trimmed));
    }

    return Array.from(keys);
  }

  rewriteMediaPlaylist(
    rawM3u8: string,
    resolveKey: (uri: string) => string,
    urlMap: Record<string, string>,
  ): string {
    const lines = rawM3u8.split(/\r?\n/);
    return lines
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return line;
        }
        if (trimmed.startsWith('#')) {
          if (
            trimmed.startsWith('#EXT-X-MAP:') ||
            trimmed.startsWith('#EXT-X-KEY:')
          ) {
            return this.rewriteUriAttribute(trimmed, (uri) => {
              const key = resolveKey(uri);
              const signedUrl = urlMap[key];
              if (!signedUrl) {
                throw new InternalServerErrorException(
                  `Missing signed URL for HLS asset key: ${key}`,
                );
              }
              return signedUrl;
            });
          }
          return line;
        }

        const key = resolveKey(trimmed);
        const signedUrl = urlMap[key];
        if (!signedUrl) {
          throw new InternalServerErrorException(
            `Missing signed URL for HLS segment key: ${key}`,
          );
        }
        return signedUrl;
      })
      .join('\n');
  }

  extractWebVttSpriteKeys(
    rawVtt: string,
    resolveKey: (fileName: string) => string,
  ): string[] {
    const keys = new Set<string>();
    const lines = rawVtt.split(/\r?\n/);
    let inCuePayload = false;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        inCuePayload = false;
        continue;
      }
      if (trimmed.includes('-->')) {
        inCuePayload = true;
        continue;
      }
      if (!inCuePayload) {
        continue;
      }
      const { fileName } = this.splitVttReference(trimmed);
      if (fileName) {
        keys.add(resolveKey(fileName));
      }
    }

    return Array.from(keys);
  }

  rewriteWebVtt(
    rawVtt: string,
    resolveKey: (fileName: string) => string,
    urlMap: Record<string, string>,
  ): string {
    const lines = rawVtt.split(/\r?\n/);
    let inCuePayload = false;

    return lines
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
          inCuePayload = false;
          return line;
        }
        if (trimmed.includes('-->')) {
          inCuePayload = true;
          return line;
        }
        if (!inCuePayload) {
          return line;
        }

        const { fileName, fragment } = this.splitVttReference(trimmed);
        if (!fileName) {
          return line;
        }
        const key = resolveKey(fileName);
        const signedUrl = urlMap[key];
        if (!signedUrl) {
          throw new InternalServerErrorException(
            `Missing signed URL for storyboard sprite key: ${key}`,
          );
        }
        return `${signedUrl}${fragment}`;
      })
      .join('\n');
  }

  private extractRenditionFromUri(uri: string): string {
    const cleaned = uri.startsWith('./') ? uri.slice(2) : uri;
    const segments = cleaned.split('/').filter(Boolean);
    return segments[0] ?? cleaned;
  }

  private extractUriAttribute(tagLine: string): string | null {
    if (
      !tagLine.startsWith('#EXT-X-MAP:') &&
      !tagLine.startsWith('#EXT-X-KEY:')
    ) {
      return null;
    }
    const match = /URI="([^"]+)"/.exec(tagLine);
    return match ? match[1] : null;
  }

  private rewriteUriAttribute(
    tagLine: string,
    replacer: (uri: string) => string,
  ): string {
    return tagLine.replace(/URI="([^"]+)"/, (_full, uri: string) => {
      return `URI="${replacer(uri)}"`;
    });
  }

  private splitVttReference(line: string): {
    fileName: string;
    fragment: string;
  } {
    const hashIdx = line.indexOf('#');
    if (hashIdx < 0) {
      return { fileName: line.trim(), fragment: '' };
    }
    return {
      fileName: line.slice(0, hashIdx).trim(),
      fragment: line.slice(hashIdx),
    };
  }
}
