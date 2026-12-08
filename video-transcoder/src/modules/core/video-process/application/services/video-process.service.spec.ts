import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type JobWatcherFactory,
  type JobWatcherSession,
  type JobWatcherSessionOptions,
  SettlementState,
  createMockJobWatcherSession,
} from '../../../job-watcher';
import {
  InboxLeaseLostException,
  type InboxServiceContract,
} from '../../../messaging';
import {
  type BatchUploadFolderInput,
  type LocalStorageService,
  MockStorageContract,
  StorageConnectionException,
  type StorageContract,
} from '../../../storage';
import {
  MockVideoTranscodeService,
  VideoTranscodeException,
} from '../../../../infra/video-transcode';
import { VideoProcessErrorCode } from '../../domain/enums/video-process-error-code.enum';
import { VideoProcessCompletedEvent } from '../../domain/events/video-process-completed.event';
import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';
import { VideoProcessException } from '../../domain/exceptions/video-process.exception';
import { VideoAssetKeys } from '../../domain/value-objects/video-asset-keys.vo';
import { type VideoProcessAttemptContext } from '../interfaces/process-video.usecase';
import { VideoProcessService } from './video-process.service';

const TEMP_DIR = '/tmp/mycast-transcode/job-abc';

function makeUploadedEvent(
  overrides: Partial<{
    id: string;
    videoId: string;
    authorId: string;
    videoKey: string;
    thumbnailKey: string | null;
    nodeId: string | undefined;
  }> = {},
): VideoUploadedEvent {
  return VideoUploadedEvent.deserialize({
    id: overrides.id ?? '6f1c1e9a-2b7d-4c55-9f31-0b8f3c7a1d20',
    occuredOn: '2026-11-27T09:00:00.000Z',
    videoId: overrides.videoId ?? 'c0a8012e-0000-4000-8000-000000000001',
    authorId: overrides.authorId ?? 'c0a8012e-0000-4000-8000-0000000000aa',
    videoKey:
      overrides.videoKey ??
      'videos/c0a8012e-0000-4000-8000-000000000001/source.mp4',
    isSuccess: true,
    thumbnailKey: 'thumbnailKey' in overrides ? overrides.thumbnailKey : null,
    nodeId: 'nodeId' in overrides ? overrides.nodeId : 'node-1',
  });
}

function makeAttemptContext(
  overrides: Partial<VideoProcessAttemptContext> = {},
): VideoProcessAttemptContext {
  return {
    eventId: '6f1c1e9a-2b7d-4c55-9f31-0b8f3c7a1d20',
    consumer: 'video-transcoder.VideoUploadConsumer',
    attemptId: 'attempt-1',
    isRetry: false,
    retryCount: 0,
    ...overrides,
  };
}

function createMocks() {
  const inbox: Pick<
    InboxServiceContract,
    'renewLease' | 'verifyAttempt' | 'completeWithOutbox'
  > = {
    renewLease: vi.fn(async () => true),
    verifyAttempt: vi.fn(async () => true),
    completeWithOutbox: vi.fn(async () => true),
  };

  let lastSessionOptions: JobWatcherSessionOptions | undefined;
  const cleanupHooks: Array<() => Promise<void> | void> = [];
  const watcher = createMockJobWatcherSession();
  const enterExecutionSpy = vi.spyOn(watcher, 'enterExecutionStage');
  const completeSpy = vi.spyOn(watcher, 'complete');
  const cancelSpy = vi.spyOn(watcher, 'cancel');
  const cancelExternallySpy = vi.spyOn(watcher, 'cancelExternally');
  const pauseSpy = vi.spyOn(watcher, 'pause');
  const resumeSpy = vi.spyOn(watcher, 'resume');
  vi.spyOn(watcher, 'onCleanup').mockImplementation((hook) => {
    cleanupHooks.push(hook);
    return () => undefined;
  });

  const jobWatcherFactory: JobWatcherFactory = {
    createSession: vi.fn((options?: JobWatcherSessionOptions) => {
      lastSessionOptions = options;
      return watcher;
    }),
  };

  const localStorage: LocalStorageService = {
    createTempDir: vi.fn(async () => TEMP_DIR),
    ensureDir: vi.fn(async () => undefined),
    writeFile: vi.fn(async (p) => p),
    readFile: vi.fn(async () => Buffer.from('x')),
    createReadStream: vi.fn(() => Readable.from(['x'])),
    createWriteStream: vi.fn(),
    deleteFile: vi.fn(async () => undefined),
    deleteDir: vi.fn(async () => undefined),
    exists: vi.fn(async () => true),
    stat: vi.fn(async () => ({
      size: 1024,
      isFile: true,
      isDirectory: false,
      modifiedAt: new Date(0),
    })),
    listFiles: vi.fn(async () => [
      join(TEMP_DIR, 'hls', '720p', 'segment_000.ts'),
      join(TEMP_DIR, 'hls', '720p', 'playlist.m3u8'),
      join(TEMP_DIR, 'hls', 'master.m3u8'),
    ]),
    resolvePath: vi.fn((...paths) => join(...paths)),
    cleanupOrphanedDirs: vi.fn(async () => ({
      deletedDirsCount: 0,
      deletedFilesCount: 0,
      freedBytes: 0,
    })),
  };

  const batchInputs: BatchUploadFolderInput[] = [];
  const storage: StorageContract = {
    ...MockStorageContract,
    downloadToFile: vi.fn(MockStorageContract.downloadToFile),
    deleteFolderSubPrefixes: vi.fn(MockStorageContract.deleteFolderSubPrefixes),
    uploadFolderBatch: vi.fn(async (input: BatchUploadFolderInput) => {
      batchInputs.push(input);
      return MockStorageContract.uploadFolderBatch(input);
    }),
  };

  const transcode = new MockVideoTranscodeService();
  vi.spyOn(transcode, 'probe').mockResolvedValue({
    duration: 120.5,
    width: 1280,
    height: 720,
    aspectRatio: '16:9',
    fps: 30,
    bitrate: 3000000,
    videoCodec: 'h264',
    audioCodec: 'aac',
    size: 45000000,
  });
  vi.spyOn(transcode, 'transcodeHls').mockResolvedValue(
    join(TEMP_DIR, 'hls', 'master.m3u8'),
  );
  vi.spyOn(transcode, 'generateThumbnail').mockResolvedValue(
    join(TEMP_DIR, 'thumbnails', 'thumbnail.jpg'),
  );
  vi.spyOn(transcode, 'generateStoryboard').mockResolvedValue({
    vttPath: join(TEMP_DIR, 'storyboard', 'storyboard.vtt'),
    spritePaths: [join(TEMP_DIR, 'storyboard', 'sprite_000.jpg')],
  });
  vi.spyOn(transcode, 'generatePreview').mockResolvedValue(
    join(TEMP_DIR, 'previews', 'preview.mp4'),
  );

  const channelEmitter = new EventEmitter();
  const managedConnectionEmitter = new EventEmitter();
  const amqpConnection = {
    channel: channelEmitter,
    managedConnection: managedConnectionEmitter,
  };

  return {
    inbox,
    jobWatcherFactory,
    watcher,
    getLastSessionOptions: () => lastSessionOptions,
    cleanupHooks,
    enterExecutionSpy,
    completeSpy,
    cancelSpy,
    cancelExternallySpy,
    pauseSpy,
    resumeSpy,
    localStorage,
    storage,
    batchInputs,
    transcode,
    amqpConnection,
    channelEmitter,
    managedConnectionEmitter,
  };
}

describe('VideoProcessService', () => {
  let mocks: ReturnType<typeof createMocks>;
  let service: VideoProcessService;

  beforeEach(() => {
    mocks = createMocks();
    service = new VideoProcessService(
      mocks.inbox as unknown as InboxServiceContract,
      mocks.jobWatcherFactory,
      mocks.localStorage,
      mocks.storage,
      mocks.transcode,
      mocks.amqpConnection as never,
    );
  });

  it('executes full pipeline with JobWatcherSession, uploads via uploadFolderBatch with master.m3u8 last, commits outbox, and cleans tempDir', async () => {
    const event = makeUploadedEvent();
    const context = makeAttemptContext();
    const result = await service.processAttempt(event, context);

    expect(result).toEqual({
      masterPlaylistKey:
        'videos/c0a8012e-0000-4000-8000-000000000001/hls/master.m3u8',
      renditions: ['720p', '480p', '360p'],
    });

    expect(mocks.storage.deleteFolderSubPrefixes).not.toHaveBeenCalled();

    const sessionOpts = mocks.getLastSessionOptions();
    expect(sessionOpts).toMatchObject({
      surveyBudgetMs: 300_000,
      surveyStallTimeoutMs: 60_000,
      stallTimeoutMs: 180_000,
      hardMaxDurationMs: 39_600_000,
    });

    // Dynamic T_max for 120.5s with [720p(2.5), 480p(1.5), 360p(1.0)] = 5.0
    // 300_000 + 120.5 * 5.0 * 1.35 * 1000 = 1_113_375
    expect(mocks.enterExecutionSpy).toHaveBeenCalledWith({
      executionBudgetMs: 1_113_375,
      stallTimeoutMs: 180_000,
    });

    expect(mocks.batchInputs).toHaveLength(1);
    const batch = mocks.batchInputs[0];
    expect(batch.folderKey).toBe(`videos/${event.videoId}/`);
    expect(batch.nodeId).toBe('node-1');
    expect(batch.finalSequentialItems).toHaveLength(1);
    expect(batch.finalSequentialItems![0].key).toBe(
      `videos/${event.videoId}/hls/master.m3u8`,
    );
    expect(batch.items.map((i) => i.key)).not.toContain(
      `videos/${event.videoId}/hls/master.m3u8`,
    );

    // Checkpoints 2b & 2c executed by MockStorageContract.uploadFolderBatch via beforeControlPlaneCall
    expect(mocks.inbox.verifyAttempt).toHaveBeenCalledTimes(2);
    expect(mocks.inbox.verifyAttempt).toHaveBeenCalledWith(
      context.eventId,
      context.consumer,
      context.attemptId,
    );

    // Checkpoint 3: completeWithOutbox
    expect(mocks.inbox.completeWithOutbox).toHaveBeenCalledTimes(1);
    const outboxCall = vi.mocked(mocks.inbox.completeWithOutbox).mock
      .calls[0][0];
    expect(outboxCall.eventId).toBe(context.eventId);
    expect(outboxCall.attemptId).toBe(context.attemptId);
    expect(outboxCall.events[0]).toBeInstanceOf(VideoProcessCompletedEvent);

    expect(mocks.completeSpy).toHaveBeenCalledTimes(1);
    expect(mocks.localStorage.deleteDir).toHaveBeenCalledWith(TEMP_DIR);
  });

  it('skips generateThumbnail and preserves inbound thumbnailKey when hasThumbnail is true', async () => {
    const event = makeUploadedEvent({
      thumbnailKey: 'videos/x/thumb.jpg',
    });

    await service.processAttempt(event, makeAttemptContext());

    expect(mocks.transcode.generateThumbnail).not.toHaveBeenCalled();
    const outboxEvent = vi.mocked(mocks.inbox.completeWithOutbox).mock
      .calls[0][0].events[0] as VideoProcessCompletedEvent;
    expect(outboxEvent.thumbnailKey).toBe('videos/x/thumb.jpg');
  });

  it('runs Checkpoint 2a (verifyAttempt) and deleteFolderSubPrefixes when isRetry is true', async () => {
    const event = makeUploadedEvent();
    const context = makeAttemptContext({ isRetry: true, retryCount: 1 });

    await service.processAttempt(event, context);

    expect(mocks.inbox.verifyAttempt).toHaveBeenCalledTimes(3);
    expect(mocks.storage.deleteFolderSubPrefixes).toHaveBeenCalledWith(
      {
        folderKey: `videos/${event.videoId}/`,
        nodeId: 'node-1',
        subPrefixes: [...VideoAssetKeys.ARTIFACT_SUBPREFIXES],
      },
      { signal: mocks.watcher.signal },
    );
  });

  it('aborts with InboxLeaseLostException before deleteFolderSubPrefixes when Checkpoint 2a fails', async () => {
    vi.mocked(mocks.inbox.verifyAttempt).mockResolvedValueOnce(false);

    await expect(
      service.processAttempt(
        makeUploadedEvent(),
        makeAttemptContext({ isRetry: true, retryCount: 1 }),
      ),
    ).rejects.toBeInstanceOf(InboxLeaseLostException);

    expect(mocks.storage.deleteFolderSubPrefixes).not.toHaveBeenCalled();
    expect(mocks.cancelExternallySpy).toHaveBeenCalledWith(
      'LEASE_LOST',
      'verifyAttempt failed',
    );
  });

  it('Checkpoint 1 condition renews lease when progress or paused and returns LEASE_LOST when renewLease returns false', async () => {
    await service.processAttempt(makeUploadedEvent(), makeAttemptContext());

    const condition = mocks.getLastSessionOptions()?.conditions?.[0];
    expect(condition?.id).toBe('inbox-lease-renew');
    expect(condition?.intervalMs).toBe(30_000);

    // No progress & not paused -> skips renewLease
    const idleResult = await condition!.check(
      { elapsedMs: 30_000, isPaused: false, hasProgressSinceLastCheck: false },
      mocks.watcher.signal,
    );
    expect(idleResult).toEqual({ ok: true });
    expect(mocks.inbox.renewLease).not.toHaveBeenCalled();

    // Progress present -> renews lease
    const activeResult = await condition!.check(
      { elapsedMs: 60_000, isPaused: false, hasProgressSinceLastCheck: true },
      mocks.watcher.signal,
    );
    expect(activeResult).toEqual({ ok: true });
    expect(mocks.inbox.renewLease).toHaveBeenCalledWith(
      '6f1c1e9a-2b7d-4c55-9f31-0b8f3c7a1d20',
      'video-transcoder.VideoUploadConsumer',
      'attempt-1',
      120,
    );

    // Lease lost -> returns ok: false, code: LEASE_LOST
    vi.mocked(mocks.inbox.renewLease).mockResolvedValueOnce(false);
    const lostResult = await condition!.check(
      { elapsedMs: 90_000, isPaused: true, hasProgressSinceLastCheck: false },
      mocks.watcher.signal,
    );
    expect(lostResult).toEqual({
      ok: false,
      code: 'LEASE_LOST',
      detail: 'Inbox lease lost',
    });
  });

  it('throws InboxLeaseLostException when completeWithOutbox (Checkpoint 3) returns false', async () => {
    vi.mocked(mocks.inbox.completeWithOutbox).mockResolvedValueOnce(false);

    await expect(
      service.processAttempt(makeUploadedEvent(), makeAttemptContext()),
    ).rejects.toBeInstanceOf(InboxLeaseLostException);

    expect(mocks.completeSpy).not.toHaveBeenCalled();
    expect(mocks.localStorage.deleteDir).toHaveBeenCalledWith(TEMP_DIR);
  });

  it('clamps dynamic T_max execution budget between 10m and 11h', async () => {
    vi.spyOn(mocks.transcode, 'probe').mockResolvedValueOnce({
      duration: 5,
      width: 640,
      height: 360,
      aspectRatio: '16:9',
      fps: 30,
      bitrate: 1000000,
      videoCodec: 'h264',
      audioCodec: 'aac',
      size: 1000000,
    });
    await service.processAttempt(makeUploadedEvent(), makeAttemptContext());
    expect(mocks.enterExecutionSpy).toHaveBeenLastCalledWith({
      executionBudgetMs: 600_000,
      stallTimeoutMs: 180_000,
    });

    vi.spyOn(mocks.transcode, 'probe').mockResolvedValueOnce({
      duration: 20_000,
      width: 1920,
      height: 1080,
      aspectRatio: '16:9',
      fps: 30,
      bitrate: 5000000,
      videoCodec: 'h264',
      audioCodec: 'aac',
      size: 500000000,
    });
    await service.processAttempt(makeUploadedEvent(), makeAttemptContext());
    expect(mocks.enterExecutionSpy).toHaveBeenLastCalledWith({
      executionBudgetMs: 39_600_000,
      stallTimeoutMs: 180_000,
    });
  });

  it('cancels watcher with AMQP_DISCONNECTED when channel emits close', async () => {
    vi.spyOn(mocks.transcode, 'transcodeHls').mockImplementationOnce(
      async (_in, _out, opts) => {
        mocks.channelEmitter.emit('close');
        expect(opts.signal?.aborted).toBe(true);
        throw new VideoTranscodeException('Aborted', 'ABORTED');
      },
    );

    let caught: unknown;
    try {
      await service.processAttempt(makeUploadedEvent(), makeAttemptContext());
    } catch (err) {
      caught = err;
    }

    expect(mocks.cancelExternallySpy).toHaveBeenCalledWith(
      'AMQP_DISCONNECTED',
      'AMQP channel/connection closed',
    );
    expect((caught as { abortInfo?: { code?: string } })?.abortInfo?.code).toBe(
      'AMQP_DISCONNECTED',
    );
    expect(mocks.localStorage.deleteDir).toHaveBeenCalledWith(TEMP_DIR);
  });

  it('does not publish VideoProcessFailedEvent on transient 5xx error, attaches stage metadata, cancels open watcher, and cleans tempDir', async () => {
    vi.spyOn(mocks.storage, 'uploadFolderBatch').mockRejectedValueOnce(
      new StorageConnectionException('S3 503'),
    );

    let caught: unknown;
    try {
      await service.processAttempt(makeUploadedEvent(), makeAttemptContext());
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(VideoProcessException);
    expect((caught as VideoProcessException).code).toBe(
      VideoProcessErrorCode.UPLOAD_FAILED,
    );
    expect((caught as { stage?: string }).stage).toBe('UPLOAD');
    expect(mocks.inbox.completeWithOutbox).not.toHaveBeenCalled();
    expect(mocks.cancelSpy).toHaveBeenCalledWith('FINALLY_CLEANUP');
    expect(mocks.watcher.settlement).toBe(SettlementState.ABORTED);
    expect(mocks.localStorage.deleteDir).toHaveBeenCalledWith(TEMP_DIR);
  });

  it('rejects missing nodeId with VideoProcessException INVALID_MESSAGE', async () => {
    await expect(
      service.processAttempt(
        makeUploadedEvent({ nodeId: undefined }),
        makeAttemptContext(),
      ),
    ).rejects.toMatchObject({
      code: VideoProcessErrorCode.INVALID_MESSAGE,
      stage: 'TRANSCODE',
    });
  });
});
