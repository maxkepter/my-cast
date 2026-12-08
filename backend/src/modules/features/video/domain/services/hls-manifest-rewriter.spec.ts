import { InternalServerErrorException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { HlsManifestRewriter } from './hls-manifest-rewriter';

describe('HlsManifestRewriter', () => {
  const rewriter = new HlsManifestRewriter();

  it('rewrites master.m3u8 variant URIs while preserving HLS tags', () => {
    const rawMaster = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720',
      '720p/playlist.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=854x480',
      './480p/playlist.m3u8',
    ].join('\n');

    const result = rewriter.rewriteMasterPlaylist(
      rawMaster,
      (rendition) => `/api/videos/vid-1/hls/${rendition}/playlist.m3u8?pt=tok`,
    );

    expect(result).toContain('#EXTM3U');
    expect(result).toContain(
      '/api/videos/vid-1/hls/720p/playlist.m3u8?pt=tok',
    );
    expect(result).toContain(
      '/api/videos/vid-1/hls/480p/playlist.m3u8?pt=tok',
    );
  });

  it('extracts deduplicated segment and EXT-X-MAP keys and rewrites media playlist', () => {
    const rawMedia = [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-TARGETDURATION:6',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:6.000,',
      'segment_000.ts',
      '#EXTINF:6.000,',
      'segment_001.ts',
      '#EXTINF:6.000,',
      'segment_000.ts',
      '#EXT-X-ENDLIST',
    ].join('\n');

    const resolveKey = (uri: string) => `videos/vid-1/hls/720p/${uri}`;
    const keys = rewriter.extractMediaPlaylistKeys(rawMedia, resolveKey);

    expect(keys).toEqual([
      'videos/vid-1/hls/720p/init.mp4',
      'videos/vid-1/hls/720p/segment_000.ts',
      'videos/vid-1/hls/720p/segment_001.ts',
    ]);

    const rewritten = rewriter.rewriteMediaPlaylist(rawMedia, resolveKey, {
      'videos/vid-1/hls/720p/init.mp4': 'https://pub.s3/init.mp4?sig=1',
      'videos/vid-1/hls/720p/segment_000.ts':
        'https://pub.s3/segment_000.ts?sig=2',
      'videos/vid-1/hls/720p/segment_001.ts':
        'https://pub.s3/segment_001.ts?sig=3',
    });

    expect(rewritten).toContain(
      '#EXT-X-MAP:URI="https://pub.s3/init.mp4?sig=1"',
    );
    expect(rewritten).toContain('https://pub.s3/segment_000.ts?sig=2');
    expect(rewritten).toContain('https://pub.s3/segment_001.ts?sig=3');
    expect(rewritten).toContain('#EXT-X-ENDLIST');
  });

  it('throws InternalServerErrorException if urlMap is missing a segment key', () => {
    const rawMedia = '#EXTM3U\n#EXTINF:6.0,\nsegment_000.ts\n';
    expect(() =>
      rewriter.rewriteMediaPlaylist(
        rawMedia,
        (uri) => `videos/vid-1/hls/720p/${uri}`,
        {},
      ),
    ).toThrow(InternalServerErrorException);
  });

  it('extracts WebVTT sprite keys and rewrites URLs preserving #xywh fragments', () => {
    const rawVtt = [
      'WEBVTT',
      '',
      '00:00:00.000 --> 00:00:05.000',
      'sprite_000.jpg#xywh=0,0,160,90',
      '',
      '00:00:05.000 --> 00:00:10.000',
      'sprite_000.jpg#xywh=160,0,160,90',
      '',
      '00:00:10.000 --> 00:00:15.000',
      'sprite_001.jpg#xywh=0,0,160,90',
    ].join('\n');

    const resolveKey = (file: string) => `videos/vid-1/storyboard/${file}`;
    const spriteKeys = rewriter.extractWebVttSpriteKeys(rawVtt, resolveKey);

    expect(spriteKeys).toEqual([
      'videos/vid-1/storyboard/sprite_000.jpg',
      'videos/vid-1/storyboard/sprite_001.jpg',
    ]);

    const rewrittenVtt = rewriter.rewriteWebVtt(rawVtt, resolveKey, {
      'videos/vid-1/storyboard/sprite_000.jpg':
        'https://pub.s3/sprite_000.jpg?X-Amz-Signature=abc',
      'videos/vid-1/storyboard/sprite_001.jpg':
        'https://pub.s3/sprite_001.jpg?X-Amz-Signature=def',
    });

    expect(rewrittenVtt).toContain(
      'https://pub.s3/sprite_000.jpg?X-Amz-Signature=abc#xywh=0,0,160,90',
    );
    expect(rewrittenVtt).toContain(
      'https://pub.s3/sprite_000.jpg?X-Amz-Signature=abc#xywh=160,0,160,90',
    );
    expect(rewrittenVtt).toContain(
      'https://pub.s3/sprite_001.jpg?X-Amz-Signature=def#xywh=0,0,160,90',
    );
  });
});
