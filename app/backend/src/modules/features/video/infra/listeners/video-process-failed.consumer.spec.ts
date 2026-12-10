import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type InboxServiceContract,
  TransportType,
} from '../../../../core/messaging';
import type { VideoProcessFailedHandler } from '../../application/handlers/video-process-failed.handler';
import { VideoProcessFailureStage } from '../../domain/enums/video-process-failure-stage.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VideoProcessFailedConsumer } from './video-process-failed.consumer';

describe('VideoProcessFailedConsumer', () => {
  let consumer: VideoProcessFailedConsumer;
  let handler: { handle: ReturnType<typeof vi.fn> };
  let inboxService: InboxServiceContract;

  beforeEach(() => {
    handler = {
      handle: vi.fn().mockResolvedValue(undefined),
    };
    inboxService = {
      tryInsert: vi.fn().mockResolvedValue(true),
      claimForExecution: vi.fn(),
      findByEventAndConsumer: vi.fn().mockResolvedValue(null),
      markAsProcessed: vi.fn().mockResolvedValue(true),
      markAsFailed: vi.fn().mockResolvedValue(true),
      deleteProcessedBefore: vi.fn().mockResolvedValue(0),
      executeOnce: vi.fn(async (_req, data, h) => {
        await h.handle(data);
        return true;
      }),
      claimWithLease: vi.fn(),
      renewLease: vi.fn().mockResolvedValue(true),
      verifyAttempt: vi.fn().mockResolvedValue(true),
      markFailedReleaseLease: vi.fn().mockResolvedValue(true),
      markExhausted: vi.fn().mockResolvedValue(true),
      completeWithOutbox: vi.fn().mockResolvedValue(true),
      failTerminalWithOutbox: vi.fn().mockResolvedValue(true),
    };

    consumer = new VideoProcessFailedConsumer(
      handler as unknown as VideoProcessFailedHandler,
      inboxService,
    );
  });

  it('ignores malformed non-object payloads without calling inboxService', async () => {
    await consumer.handleVideoProcessFailed(
      null as unknown as Record<string, unknown>,
    );
    await consumer.handleVideoProcessFailed(
      [] as unknown as Record<string, unknown>,
    );

    expect(inboxService.executeOnce).not.toHaveBeenCalled();
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it('ignores payload without videoId', async () => {
    await consumer.handleVideoProcessFailed({ reason: 'Missing videoId' });

    expect(inboxService.executeOnce).not.toHaveBeenCalled();
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it.each([
    VideoProcessFailureStage.TRANSCODE,
    VideoProcessFailureStage.UPLOAD,
    VideoProcessFailureStage.DLQ,
  ])(
    'forwards valid stage=%s into VideoProcessFailedEvent via InboxService.executeOnce',
    async (stage) => {
      const eventId = '22222222-2222-4222-8222-222222222222';
      const videoId = '11111111-1111-4111-8111-111111111111';

      await consumer.handleVideoProcessFailed({
        id: eventId,
        videoId,
        reason: 'Failure at stage',
        errorCode: 'ERR_STAGE',
        stage,
      });

      expect(inboxService.executeOnce).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId,
          consumer: 'VideoProcessFailedConsumer',
          eventType: VideoProcessFailedEvent.EVENT_NAME,
          transport: TransportType.REDIS_STREAM,
          source: VideoProcessFailedEvent.EVENT_NAME,
        }),
        expect.objectContaining({
          videoId,
          reason: 'Failure at stage',
          errorCode: 'ERR_STAGE',
          stage,
        }),
        handler,
      );
      expect(handler.handle).toHaveBeenCalledTimes(1);
    },
  );

  it('strips invalid stage values to undefined and delegates cleanly', async () => {
    const videoId = '11111111-1111-4111-8111-111111111111';

    await consumer.handleVideoProcessFailed({
      videoId,
      reason: 'Unknown stage',
      stage: 'UNKNOWN_STAGE',
    });

    expect(handler.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId,
        stage: undefined,
      }),
    );
  });
});
