import * as fs from 'fs';
import * as nodePath from 'path';
import { spawn } from 'child_process';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from '@ffmpeg-installer/ffmpeg';
import ffprobePath from '@ffprobe-installer/ffprobe';
import {
  CompressionOptions,
  CompressionResult,
  HlsOptions,
  StoryboardOptions,
  StoryboardResult,
  ThumbnailOptions,
  VideoMetadata,
  VideoTranscodeContract,
  TranscodeExecutionHooks,
} from '../contracts/video-transcode.contract';
import { VideoTranscodeException } from '../domain/exceptions/video-transcode.exception';

if (ffmpegPath?.path) {
  ffmpeg.setFfmpegPath(ffmpegPath.path);
}
if (ffprobePath?.path) {
  ffmpeg.setFfprobePath(ffprobePath.path);
}

function formatVttTime(seconds: number): string {
  const totalMs = Math.round(seconds * 1000);
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

@Injectable()
export class FfmpegVideoTranscodeService implements VideoTranscodeContract {
  constructor(@Optional() private readonly config?: ConfigService) {}
  private threads() {
    const n = Number(this.config?.get('FFMPEG_THREADS', 2));
    return Number.isInteger(n) && n >= 1 && n <= 16 ? n : 2;
  }
  private run(
    cmd: ReturnType<typeof ffmpeg>,
    output: string,
    stage: string,
    hooks: TranscodeExecutionHooks | undefined,
    code: string,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (hooks?.signal?.aborted) return reject(this.aborted(hooks.signal));
      let seconds = -1;
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        try {
          cmd.kill('SIGKILL');
        } finally {
          cleanup();
          reject(this.aborted(hooks?.signal));
        }
      };
      const cleanup = () =>
        hooks?.signal?.removeEventListener('abort', onAbort);
      hooks?.signal?.addEventListener('abort', onAbort, { once: true });
      if (hooks?.signal?.aborted) {
        onAbort();
        return;
      }
      cmd
        .outputOptions([`-threads ${this.threads()}`])
        .on('progress', (p) => {
          const parts = p.timemark?.split(':').map(Number);
          if (
            !parts ||
            parts.length !== 3 ||
            parts.some((v) => !Number.isFinite(v))
          )
            return;
          const value = parts[0] * 3600 + parts[1] * 60 + parts[2];
          if (value > seconds) {
            seconds = value;
            hooks?.onProgressHeartbeat?.({
              stage,
              timemark: p.timemark,
              percent: p.percent,
            });
          }
        })
        .on('end', () => {
          if (settled) return;
          settled = true;
          cleanup();
          if (hooks?.signal?.aborted) reject(this.aborted(hooks.signal));
          else {
            hooks?.onProgressHeartbeat?.({ stage });
            resolve();
          }
        })
        .on('error', (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(
            hooks?.signal?.aborted
              ? this.aborted(hooks.signal)
              : new VideoTranscodeException(err.message, code, err),
          );
        })
        .save(output);
    });
  }
  private aborted(signal?: AbortSignal) {
    return new VideoTranscodeException(
      'Transcode operation aborted',
      'ABORTED',
      signal?.reason,
    );
  }
  async probe(
    filePath: string,
    options?: TranscodeExecutionHooks,
  ): Promise<VideoMetadata> {
    if (options?.signal?.aborted) throw this.aborted(options.signal);
    const metadata = await new Promise<any>((resolve, reject) => {
      if (options?.signal?.aborted) return reject(this.aborted(options.signal));
      const child = spawn(
        ffprobePath.path,
        [
          '-v',
          'error',
          '-print_format',
          'json',
          '-show_streams',
          '-show_format',
          filePath,
        ],
        { windowsHide: true },
      );
      let stdout = '',
        stderr = '',
        settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        options?.signal?.removeEventListener('abort', abort);
        if (error)
          reject(
            options?.signal?.aborted
              ? this.aborted(options.signal)
              : new VideoTranscodeException(
                  error.message,
                  'PROBE_FAILED',
                  error,
                ),
          );
        else {
          try {
            resolve(JSON.parse(stdout));
          } catch (e) {
            reject(
              new VideoTranscodeException(
                'Invalid ffprobe output',
                'PROBE_FAILED',
                e,
              ),
            );
          }
        }
      };
      const abort = () => {
        child.kill('SIGKILL');
        finish(this.aborted(options?.signal));
      };
      options?.signal?.addEventListener('abort', abort, { once: true });
      if (options?.signal?.aborted) abort();
      child.stdout?.on('data', (chunk) => (stdout += chunk.toString()));
      child.stderr?.on('data', (chunk) => (stderr += chunk.toString()));
      child.once('error', finish);
      child.once('close', (code) =>
        code === 0
          ? finish()
          : finish(new Error(stderr || `ffprobe exited ${code}`)),
      );
    });
    if (options?.signal?.aborted) throw this.aborted(options.signal);
    const videoStream = metadata.streams?.find(
      (s: any) => s.codec_type === 'video',
    );
    if (!videoStream)
      throw new VideoTranscodeException(
        'File does not contain a valid video stream',
        'INVALID_MEDIA',
      );
    const width = Number(videoStream.width) || 0,
      height = Number(videoStream.height) || 0;
    const duration = Number(
      metadata.format?.duration ?? videoStream.duration ?? 0,
    );
    if (duration <= 0 || width <= 0 || height <= 0)
      throw new VideoTranscodeException(
        'Invalid video duration or dimensions',
        'INVALID_MEDIA',
      );
    const fpsValue = videoStream.r_frame_rate || videoStream.avg_frame_rate;
    let fps = 24;
    if (typeof fpsValue === 'string' && fpsValue.includes('/')) {
      const [n, d] = fpsValue.split('/').map(Number);
      if (d && Number.isFinite(n) && Number.isFinite(d))
        fps = Number((n / d).toFixed(3));
    } else if (fpsValue && Number.isFinite(Number(fpsValue)))
      fps = Number(fpsValue);
    let aspectRatio = videoStream.display_aspect_ratio;
    if (!aspectRatio || aspectRatio === '0:1' || aspectRatio === 'N/A') {
      const gcd = (a: number, b: number): number =>
        b === 0 ? a : gcd(b, a % b);
      const divisor = gcd(width, height);
      aspectRatio = divisor ? `${width / divisor}:${height / divisor}` : '16:9';
    }
    const audio = metadata.streams?.find((s: any) => s.codec_type === 'audio');
    options?.onProgressHeartbeat?.({ stage: 'probe' });
    return {
      duration,
      width,
      height,
      aspectRatio,
      fps,
      bitrate: Number(metadata.format?.bit_rate ?? videoStream.bit_rate ?? 0),
      videoCodec: videoStream.codec_name ?? 'unknown',
      audioCodec: audio?.codec_name ?? 'none',
      size: Number(metadata.format?.size ?? 0),
    };
  }

  async validate(filePath: string): Promise<boolean> {
    try {
      const metadata = await this.probe(filePath);
      return metadata.duration > 0 && metadata.width > 0 && metadata.height > 0;
    } catch {
      return false;
    }
  }

  async generateThumbnail(
    inputPath: string,
    outputPath: string,
    options?: ThumbnailOptions,
  ): Promise<string> {
    await fs.promises.mkdir(nodePath.dirname(outputPath), { recursive: true });
    const timestamp = options?.timestampSec ?? 1;

    const cmd = ffmpeg(inputPath).seekInput(timestamp).frames(1);
    if (options?.width || options?.height)
      cmd.size(`${options.width ?? '?'}x${options.height ?? '?'}`);
    await this.run(cmd, outputPath, 'thumbnail', options, 'THUMBNAIL_FAILED');

    return outputPath;
  }

  async generateStoryboard(
    inputPath: string,
    outputDir: string,
    opt: StoryboardOptions,
  ): Promise<StoryboardResult> {
    await fs.promises.mkdir(outputDir, { recursive: true });
    const metadata = await this.probe(inputPath, opt);
    const duration = metadata.duration;
    const totalFrames = Math.max(1, Math.floor(duration / opt.intervalSec));
    const columns = opt.columns;
    const rows = Math.min(10, Math.max(1, Math.ceil(totalFrames / columns)));
    const framesPerSheet = columns * rows;
    const spritePattern = nodePath.join(outputDir, 'sprite_%03d.jpg');

    await this.run(
      ffmpeg(inputPath).outputOptions([
        `-vf fps=1/${opt.intervalSec},scale=${opt.width}:${opt.height},tile=${columns}x${rows}`,
      ]),
      spritePattern,
      'storyboard_sprites',
      opt,
      'STORYBOARD_FAILED',
    );

    let vttContent = 'WEBVTT\n\n';
    for (let i = 0; i < totalFrames; i++) {
      const startSec = i * opt.intervalSec;
      const endSec = Math.min(duration, (i + 1) * opt.intervalSec);
      const sheetIndex = Math.floor(i / framesPerSheet);
      const frameInSheet = i % framesPerSheet;
      const col = frameInSheet % columns;
      const row = Math.floor(frameInSheet / columns);
      const x = col * opt.width;
      const y = row * opt.height;
      const spriteFile = `sprite_${String(sheetIndex).padStart(3, '0')}.jpg`;

      vttContent += `${formatVttTime(startSec)} --> ${formatVttTime(endSec)}\n`;
      vttContent += `${spriteFile}#xywh=${x},${y},${opt.width},${opt.height}\n\n`;
    }

    const vttPath = nodePath.join(outputDir, 'storyboard.vtt');
    if (opt.signal?.aborted) throw this.aborted(opt.signal);
    await fs.promises.writeFile(vttPath, vttContent, 'utf-8');
    opt.onProgressHeartbeat?.({ stage: 'storyboard_vtt' });

    const dirEntries = await fs.promises.readdir(outputDir);
    const spritePaths = dirEntries
      .filter((f) => /^sprite_\d+\.jpg$/.test(f))
      .sort()
      .map((f) => nodePath.join(outputDir, f));

    return { vttPath, spritePaths };
  }

  async generatePreview(
    inputPath: string,
    outputPath: string,
    opt?: { durationSec?: number; fps?: number } & TranscodeExecutionHooks,
  ): Promise<string> {
    await fs.promises.mkdir(nodePath.dirname(outputPath), { recursive: true });
    const durationSec = opt?.durationSec ?? 4;
    const fps = opt?.fps ?? 15;

    const metadata = await this.probe(inputPath, opt).catch((error) => {
      if (opt?.signal?.aborted) throw error;
      return null;
    });
    const startTime = metadata
      ? Math.max(0, Math.floor(metadata.duration / 4))
      : 0;

    await this.run(
      ffmpeg(inputPath)
        .seekInput(startTime)
        .duration(durationSec)
        .fps(fps)
        .noAudio()
        .videoCodec('libx264')
        .outputOptions([
          '-preset veryfast',
          '-crf 26',
          '-vf scale=min(480\\,iw):-2',
          '-movflags +faststart',
        ]),
      outputPath,
      'preview',
      opt,
      'PREVIEW_FAILED',
    );

    return outputPath;
  }

  async extractAudio(
    inputPath: string,
    outputPath: string,
    opt?: { format?: 'mp3' | 'aac' | 'wav' } & TranscodeExecutionHooks,
  ): Promise<string> {
    await fs.promises.mkdir(nodePath.dirname(outputPath), { recursive: true });
    const format = opt?.format ?? 'mp3';

    const cmd = ffmpeg(inputPath).noVideo();
    if (format === 'mp3') cmd.audioCodec('libmp3lame').audioBitrate('192k');
    else if (format === 'aac') cmd.audioCodec('aac').audioBitrate('192k');
    else cmd.audioCodec('pcm_s16le');
    await this.run(cmd, outputPath, 'audio', opt, 'AUDIO_EXTRACTION_FAILED');

    return outputPath;
  }

  async transcodeHls(
    inputPath: string,
    outputDir: string,
    opt: HlsOptions,
  ): Promise<string> {
    await fs.promises.mkdir(outputDir, { recursive: true });
    const segmentDuration = opt.segmentDuration ?? 4;
    const totalRenditions = opt.renditions.length;

    for (let idx = 0; idx < totalRenditions; idx++) {
      const rendition = opt.renditions[idx];
      const renditionDir = nodePath.join(outputDir, rendition.resolution);
      await fs.promises.mkdir(renditionDir, { recursive: true });

      const renditionPlaylist = nodePath.join(renditionDir, 'playlist.m3u8');
      const segmentPattern = nodePath.join(renditionDir, 'segment_%03d.ts');
      const vBitrateK = parseInt(rendition.videoBitrate, 10) || 1000;

      const command = ffmpeg(inputPath)
        .videoCodec('libx264')
        .audioCodec('aac')
        .outputOptions([
          '-preset veryfast',
          `-vf scale=${rendition.width}:${rendition.height}`,
          `-b:v ${rendition.videoBitrate}`,
          `-maxrate ${rendition.videoBitrate}`,
          `-bufsize ${vBitrateK * 2}k`,
          `-b:a ${rendition.audioBitrate}`,
          '-f hls',
          `-hls_time ${segmentDuration}`,
          '-hls_playlist_type vod',
          `-hls_segment_filename ${segmentPattern}`,
        ])
        .on('progress', (progress) => {
          if (opt.onProgress && progress?.percent != null) {
            const renditionPercent = Math.min(
              100,
              Math.max(0, progress.percent),
            );
            const overall = Math.round(
              ((idx + renditionPercent / 100) / totalRenditions) * 100,
            );
            opt.onProgress(overall);
          }
        });
      await this.run(
        command,
        renditionPlaylist,
        'rendition_playlist',
        opt,
        'HLS_TRANSCODE_FAILED',
      );
    }

    let masterContent =
      '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-INDEPENDENT-SEGMENTS\n';
    for (const rendition of opt.renditions) {
      const vBitrate = (parseInt(rendition.videoBitrate, 10) || 1000) * 1000;
      const aBitrate = (parseInt(rendition.audioBitrate, 10) || 128) * 1000;
      const bandwidth = vBitrate + aBitrate;

      masterContent += `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${rendition.width}x${rendition.height},NAME="${rendition.resolution}"\n`;
      masterContent += `${rendition.resolution}/playlist.m3u8\n`;
    }

    const masterPath = nodePath.join(outputDir, 'master.m3u8');
    await fs.promises.writeFile(masterPath, masterContent, 'utf-8');
    opt.onProgress?.(100);
    opt.onProgressHeartbeat?.({ stage: 'rendition_playlist', percent: 100 });

    return masterPath;
  }

  async compress(
    inputPath: string,
    outputPath: string,
    opt?: CompressionOptions,
  ): Promise<CompressionResult> {
    await fs.promises.mkdir(nodePath.dirname(outputPath), { recursive: true });
    const originalSizeBytes = (await fs.promises.stat(inputPath)).size;

    let vCodec = 'libx264';
    if (opt?.codec === 'h265') vCodec = 'libx265';
    else if (opt?.codec === 'av1') vCodec = 'libsvtav1';

    const preset = opt?.preset ?? 'medium';
    const audioBitrate = opt?.audioBitrate ?? '128k';
    const outputOptions: string[] = [`-preset ${preset}`];

    if (opt?.targetSizeMb) {
      const metadata = await this.probe(inputPath);
      const duration = metadata.duration || 1;
      const targetBits = opt.targetSizeMb * 8 * 1024 * 1024;
      const totalBitrateBps = targetBits / duration;
      const aBitrateBps = (parseInt(audioBitrate, 10) || 128) * 1000;
      const vBitrateBps = Math.max(
        100000,
        Math.floor(totalBitrateBps - aBitrateBps),
      );
      const vBitrateK = Math.floor(vBitrateBps / 1000);

      outputOptions.push(`-b:v ${vBitrateK}k`);
      outputOptions.push(`-maxrate ${Math.floor(vBitrateK * 1.5)}k`);
      outputOptions.push(`-bufsize ${vBitrateK * 2}k`);
    } else {
      const crf = opt?.crf ?? 23;
      outputOptions.push(`-crf ${crf}`);
      if (opt?.maxBitrate) {
        outputOptions.push(`-maxrate ${opt.maxBitrate}`);
        const maxNumeric = parseInt(opt.maxBitrate, 10);
        if (maxNumeric) outputOptions.push(`-bufsize ${maxNumeric * 2}k`);
      }
    }

    if (opt?.scale) {
      const w = opt.scale.width ?? -2;
      const h = opt.scale.height ?? -2;
      outputOptions.push(`-vf scale=${w}:${h}`);
    }

    const command = ffmpeg(inputPath)
      .videoCodec(vCodec)
      .audioCodec('aac')
      .audioBitrate(audioBitrate)
      .outputOptions(outputOptions)
      .on('progress', (progress) => {
        if (opt?.onProgress && progress?.percent != null) {
          opt.onProgress(
            Math.min(100, Math.max(0, Math.round(progress.percent))),
          );
        }
      });
    await this.run(command, outputPath, 'compress', opt, 'COMPRESSION_FAILED');

    const compressedSizeBytes = (await fs.promises.stat(outputPath)).size;
    const compressionRatio =
      compressedSizeBytes > 0
        ? Number((originalSizeBytes / compressedSizeBytes).toFixed(2))
        : 1;

    opt?.onProgress?.(100);

    return {
      outputPath,
      originalSizeBytes,
      compressedSizeBytes,
      compressionRatio,
    };
  }
}
