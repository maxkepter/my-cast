import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { extname, join } from 'node:path';
import {
  JOB_WATCHER_FACTORY,
  type JobAbortInfo,
  type JobWatcherFactory,
  type JobWatcherSession,
  SettlementState,
} from '../../../job-watcher';
import {
  INBOX_SERVICE,
  InboxLeaseLostException,
  type InboxServiceContract,
} from '../../../messaging';
import {
  LOCAL_STORAGE_SERVICE,
  type LocalStorageService,
  STORAGE_CONTRACT,
  type StorageContract,
} from '../../../storage';
import {
  type HlsRendition,
  type TranscodeProgressHeartbeat,
  VIDEO_TRANSCODE_CONTRACT,
  type VideoTranscodeContract,
} from '../../../../infra/video-transcode';
import { VideoProcessErrorCode } from '../../domain/enums/video-process-error-code.enum';
import { VideoProcessCompletedEvent } from '../../domain/events/video-process-completed.event';
import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';
import { VideoProcessException } from '../../domain/exceptions/video-process.exception';
import { HlsRenditionLadder } from '../../domain/value-objects/hls-rendition-ladder.vo';
import { VideoArtifactUploadPlanner } from '../../domain/value-objects/video-artifact-upload-planner.vo';
import { VideoAssetKeys } from '../../domain/value-objects/video-asset-keys.vo';
import {
  type ProcessVideoUseCase,
  type VideoProcessAttemptContext,
  type VideoProcessResult,
  type VideoProcessStage,
} from '../interfaces/process-video.usecase';

const SURVEY_BUDGET_MS = 300_000;
const SURVEY_STALL_TIMEOUT_MS = 60_000;
const EXECUTION_STALL_TIMEOUT_MS = 180_000;
const HARD_MAX_DURATION_MS = 39_600_000;
const MIN_EXECUTION_BUDGET_MS = 600_000;
const DEFAULT_LEASE_RENEW_INTERVAL_MS = 30_000;
const LEASE_RENEW_TIMEOUT_MS = 15_000;
const DEFAULT_LEASE_TTL_SECONDS = 120;

interface EventEmitterLike {
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener?(
    event: string,
    listener: (...args: unknown[]) => void,
  ): unknown;
  off?(event: string, listener: (...args: unknown[]) => void): unknown;
}

function safeExt(videoKey: string): string {
  const ext = extname(videoKey);
  return /^\.[a-z0-9]{1,5}$/i.test(ext) ? ext : '.mp4';
}

function positiveIntOr(raw: unknown, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function attachProcessErrorMetadata(
  error: unknown,
  stage: VideoProcessStage,
  abortInfo: JobAbortInfo | null,
): Error {
  const err =
    error instanceof Error
      ? error
      : new VideoProcessException(
          typeof error === 'string' ? error : 'Video processing failed',
          VideoProcessErrorCode.UNKNOWN,
          error,
        );
  return Object.assign(err, { stage, abortInfo });
}

@Injectable()
export class VideoProcessService implements ProcessVideoUseCase {
  private readonly logger = new Logger(VideoProcessService.name);

  constructor(
    @Inject(INBOX_SERVICE)
    private readonly inbox: InboxServiceContract,
    @Inject(JOB_WATCHER_FACTORY)
    private readonly jobWatcherFactory: JobWatcherFactory,
    @Inject(LOCAL_STORAGE_SERVICE)
    private readonly localStorage: LocalStorageService,
    @Inject(STORAGE_CONTRACT)
    private readonly storage: StorageContract,
    @Inject(VIDEO_TRANSCODE_CONTRACT)
    private readonly transcode: VideoTranscodeContract,
    @Optional()
    private readonly amqpConnection?: AmqpConnection,
    @Optional()
    private readonly config?: ConfigService,
  ) {}

  async processAttempt(
    event: VideoUploadedEvent,
    context: VideoProcessAttemptContext,
  ): Promise<VideoProcessResult> {
    let currentStage: VideoProcessStage = 'TRANSCODE';
    let tempDir: string | undefined;

    const keys = VideoAssetKeys.for(event.videoId);
    const nodeId = event.nodeId?.trim();
    if (!nodeId) {
      throw attachProcessErrorMetadata(
        new VideoProcessException(
          'Missing storage nodeId for video processing',
          VideoProcessErrorCode.INVALID_MESSAGE,
        ),
        currentStage,
        null,
      );
    }

    const leaseRenewIntervalMs = positiveIntOr(
      this.config?.get('JOB_WATCHER_LEASE_RENEW_INTERVAL_MS') ??
        this.config?.get('WATCHDOG_RENEW_INTERVAL_MS') ??
        process.env.JOB_WATCHER_LEASE_RENEW_INTERVAL_MS ??
        process.env.WATCHDOG_RENEW_INTERVAL_MS,
      DEFAULT_LEASE_RENEW_INTERVAL_MS,
    );
    const leaseTtlSeconds = positiveIntOr(
      this.config?.get('INBOX_LEASE_TTL_SECONDS') ??
        process.env.INBOX_LEASE_TTL_SECONDS,
      DEFAULT_LEASE_TTL_SECONDS,
    );

    const watcher = this.jobWatcherFactory.createSession({
      surveyBudgetMs: SURVEY_BUDGET_MS,
      surveyStallTimeoutMs: SURVEY_STALL_TIMEOUT_MS,
      stallTimeoutMs: EXECUTION_STALL_TIMEOUT_MS,
      hardMaxDurationMs: HARD_MAX_DURATION_MS,
      conditions: [
        {
          id: 'inbox-lease-renew',
          intervalMs: leaseRenewIntervalMs,
          timeoutMs: LEASE_RENEW_TIMEOUT_MS,
          check: async (ctx) => {
            if (!ctx.hasProgressSinceLastCheck && !ctx.isPaused) {
              return { ok: true };
            }
            const renewed = await this.inbox.renewLease(
              context.eventId,
              context.consumer,
              context.attemptId,
              leaseTtlSeconds,
            );
            if (!renewed) {
              return {
                ok: false,
                code: 'LEASE_LOST',
                detail: 'Inbox lease lost',
              };
            }
            return { ok: true };
          },
        },
      ],
    });

    this.registerAmqpDisconnectListeners(watcher);

    const assertActiveAttempt = async (): Promise<void> => {
      if (watcher.signal.aborted) {
        if (watcher.abortInfo?.code === 'LEASE_LOST') {
          throw new InboxLeaseLostException(context.eventId, context.consumer);
        }
        throw new VideoProcessException(
          watcher.abortInfo?.detail ?? 'Video processing aborted',
          VideoProcessErrorCode.UNKNOWN,
          watcher.abortInfo,
        );
      }
      const ok = await this.inbox.verifyAttempt(
        context.eventId,
        context.consumer,
        context.attemptId,
      );
      if (!ok) {
        watcher.cancelExternally('LEASE_LOST', 'verifyAttempt failed');
        throw new InboxLeaseLostException(context.eventId, context.consumer);
      }
    };

    try {
      if (context.isRetry) {
        await assertActiveAttempt();
        await this.storage.deleteFolderSubPrefixes(
          {
            folderKey: keys.folderKey,
            nodeId,
            subPrefixes: [...VideoAssetKeys.ARTIFACT_SUBPREFIXES],
          },
          { signal: watcher.signal },
        );
        watcher.reportProgress('delete-subprefixes');
      }

      tempDir = await this.localStorage.createTempDir('job-');
      const inputPath = join(tempDir, `source${safeExt(event.videoKey)}`);

      try {
        await this.storage.downloadToFile(event.videoKey, inputPath, {
          signal: watcher.signal,
          onProgress: () => watcher.reportProgress('download'),
        });
      } catch (error) {
        if (
          error instanceof InboxLeaseLostException ||
          error instanceof VideoProcessException
        ) {
          throw error;
        }
        throw new VideoProcessException(
          error instanceof Error
            ? error.message
            : 'Failed to download source video',
          VideoProcessErrorCode.DOWNLOAD_FAILED,
          error,
        );
      }

      const transcodeHooks = {
        signal: watcher.signal,
        onProgressHeartbeat: (hb: TranscodeProgressHeartbeat) =>
          watcher.reportProgress(hb.stage),
      };

      const metadata = await this.transcode.probe(inputPath, transcodeHooks);
      const renditions = HlsRenditionLadder.DEFAULT.select(metadata);

      const executionBudgetMs = this.computeDynamicExecutionBudgetMs(
        metadata.duration,
        renditions,
        watcher.hardMaxDurationMs,
      );
      watcher.enterExecutionStage({
        executionBudgetMs,
        stallTimeoutMs: EXECUTION_STALL_TIMEOUT_MS,
      });

      const hlsDir = join(tempDir, 'hls');
      await this.transcode.transcodeHls(inputPath, hlsDir, {
        segmentDuration: 6,
        renditions,
        ...transcodeHooks,
      });

      let thumbnailKey: string;
      let generatedThumbnailPath: string | undefined;
      if (!event.hasThumbnail) {
        const thumbnailsDir = join(tempDir, 'thumbnails');
        await this.localStorage.ensureDir(thumbnailsDir);
        generatedThumbnailPath = join(thumbnailsDir, 'thumbnail.jpg');
        await this.transcode.generateThumbnail(
          inputPath,
          generatedThumbnailPath,
          {
            timestampSec: Math.min(1, metadata.duration / 2),
            ...transcodeHooks,
          },
        );
        thumbnailKey = keys.thumbnailKey;
      } else {
        thumbnailKey = event.thumbnailKey as string;
      }

      const storyboardDir = join(tempDir, 'storyboard');
      const storyboard = await this.transcode.generateStoryboard(
        inputPath,
        storyboardDir,
        {
          intervalSec: 5,
          width: 160,
          height: 90,
          columns: 10,
          ...transcodeHooks,
        },
      );

      const previewsDir = join(tempDir, 'previews');
      await this.localStorage.ensureDir(previewsDir);
      const previewLocalPath = join(previewsDir, 'preview.mp4');
      await this.transcode.generatePreview(
        inputPath,
        previewLocalPath,
        transcodeHooks,
      );

      currentStage = 'UPLOAD';
      const hlsFiles = await this.localStorage.listFiles(hlsDir, true);
      const plan = await VideoArtifactUploadPlanner.plan({
        keys,
        hlsDir,
        hlsFiles,
        generatedThumbnailPath,
        storyboard,
        previewLocalPath,
        statFile: (filePath) => this.localStorage.stat(filePath),
      });

      try {
        await this.storage.uploadFolderBatch({
          folderKey: keys.folderKey,
          nodeId,
          items: plan.parallelItems,
          finalSequentialItems: plan.finalSequentialItems,
          hooks: {
            signal: watcher.signal,
            onProgress: (_bytes, detail) =>
              watcher.reportProgress(detail ?? 'upload'),
            pauseStall: () => watcher.pause(),
            resumeStall: () => watcher.resume(),
            beforeControlPlaneCall: async () => {
              await assertActiveAttempt();
            },
          },
        });
      } catch (error) {
        if (
          error instanceof InboxLeaseLostException ||
          error instanceof VideoProcessException
        ) {
          throw error;
        }
        throw new VideoProcessException(
          error instanceof Error
            ? error.message
            : 'Failed to upload video artifacts',
          VideoProcessErrorCode.UPLOAD_FAILED,
          error,
        );
      }

      const renditionNames = renditions.map((r) => r.resolution);
      const completedEvent = new VideoProcessCompletedEvent({
        videoId: event.videoId,
        authorId: event.authorId,
        videoKey: event.videoKey,
        masterPlaylistKey: keys.masterPlaylistKey,
        thumbnailKey,
        storyboardVttKey: plan.storyboardVttKey,
        storyboardSpriteKeys: plan.storyboardSpriteKeys,
        previewKey: keys.previewKey,
        renditions: renditionNames,
        duration: metadata.duration,
        width: metadata.width,
        height: metadata.height,
      });

      const committed = await this.inbox.completeWithOutbox({
        eventId: context.eventId,
        consumer: context.consumer,
        attemptId: context.attemptId,
        events: [completedEvent],
      });
      if (!committed) {
        throw new InboxLeaseLostException(context.eventId, context.consumer);
      }

      watcher.complete();

      return {
        masterPlaylistKey: keys.masterPlaylistKey,
        renditions: renditionNames,
      };
    } catch (error) {
      throw attachProcessErrorMetadata(error, currentStage, watcher.abortInfo);
    } finally {
      if (watcher.settlement === SettlementState.OPEN) {
        watcher.cancel('FINALLY_CLEANUP');
      }
      if (tempDir) {
        await this.localStorage.deleteDir(tempDir).catch(() => {
          this.logger.warn('Failed to cleanup temp directory');
        });
      }
    }
  }

  private computeDynamicExecutionBudgetMs(
    durationSec: number,
    renditions: ReadonlyArray<Pick<HlsRendition, 'height'>>,
    hardMaxMs: number,
  ): number {
    const sumWeights = renditions.reduce((sum, r) => {
      const weight =
        r.height <= 360
          ? 1.0
          : r.height <= 480
            ? 1.5
            : r.height <= 720
              ? 2.5
              : 4.5;
      return sum + weight;
    }, 0);
    const computedMs =
      SURVEY_BUDGET_MS + Math.max(0, durationSec) * sumWeights * 1.35 * 1000;
    const minMs = Math.min(MIN_EXECUTION_BUDGET_MS, hardMaxMs);
    const maxMs = Math.min(HARD_MAX_DURATION_MS, hardMaxMs);
    return Math.max(minMs, Math.min(maxMs, Math.round(computedMs)));
  }

  private registerAmqpDisconnectListeners(watcher: JobWatcherSession): void {
    const conn = this.amqpConnection as unknown as
      | {
          managedConnection?: EventEmitterLike;
          channel?: EventEmitterLike;
          connection?: EventEmitterLike;
          channels?: Record<string, EventEmitterLike>;
        }
      | undefined;
    if (!conn) {
      return;
    }

    const emitters = new Set<EventEmitterLike>();
    for (const candidate of [
      conn.managedConnection,
      conn.channel,
      conn.connection,
      ...Object.values(conn.channels ?? {}),
    ]) {
      if (candidate && typeof candidate.on === 'function') {
        emitters.add(candidate);
      }
    }

    if (emitters.size === 0) {
      return;
    }

    const onDisconnect = () => {
      watcher.cancelExternally(
        'AMQP_DISCONNECTED',
        'AMQP channel/connection closed',
      );
    };

    for (const emitter of emitters) {
      emitter.on?.('close', onDisconnect);
      emitter.on?.('disconnect', onDisconnect);
    }

    watcher.onCleanup(() => {
      for (const emitter of emitters) {
        if (typeof emitter.removeListener === 'function') {
          emitter.removeListener('close', onDisconnect);
          emitter.removeListener('disconnect', onDisconnect);
        } else if (typeof emitter.off === 'function') {
          emitter.off('close', onDisconnect);
          emitter.off('disconnect', onDisconnect);
        }
      }
    });
  }
}
