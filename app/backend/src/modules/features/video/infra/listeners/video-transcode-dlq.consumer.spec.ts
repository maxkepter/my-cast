import { Nack } from '@golevelup/nestjs-rabbitmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type InboxServiceContract,
  TransportType,
} from '../../../../core/messaging';
import type { VideoProcessFailedHandler } from '../../application/handlers/video-process-failed.handler';
import { VideoProcessFailureStage } from '../../domain/enums/video-process-failure-stage.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VIDEO_TRANSCODE_DLQ } from '../messaging/video-messaging.topology';
import { VideoTranscodeDlqConsumer } from './video-transcode-dlq.consumer';

describe('VideoTranscodeDlqConsumer', () => {
  let consumer: VideoTranscodeDlqConsumer;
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

    consumer = new VideoTranscodeDlqConsumer(
      handler as unknown as VideoProcessFailedHandler,
      inboxService,
    );
  });

  it('extracts x-last-error & x-failed-stage headers and invokes VideoProcessFailedHandler with stage=DLQ via InboxService', async () => {
    const videoId = '11111111-1111-4111-8111-111111111111';
    const eventId = '22222222-2222-4222-8222-222222222222';

    const res = await consumer.handleTranscodeDlq(
      {
        id: eventId,
        videoId,
        authorId: 'creator-1',
        videoKey: `videos/${videoId}/video.mp4`,
      },
      {
        properties: {
          headers: {
            'x-last-error': 'FFmpeg exited with code 137',
            'x-failed-stage': 'TRANSCODE',
            'x-error-code': 'WATCHDOG_ABORTED',
          },
        },
      },
    );

    expect(res).toBeUndefined();
    expect(inboxService.executeOnce).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId,
        consumer: 'VideoTranscodeDlqConsumer',
        eventType: VideoProcessFailedEvent.EVENT_NAME,
        transport: TransportType.RABBITMQ,
        source: VIDEO_TRANSCODE_DLQ,
      }),
      expect.objectContaining({
        videoId,
        authorId: 'creator-1',
        videoKey: `videos/${videoId}/video.mp4`,
        reason: '[TRANSCODE] FFmpeg exited with code 137',
        errorCode: 'WATCHDOG_ABORTED',
        stage: VideoProcessFailureStage.DLQ,
      }),
      handler,
    );
    expect(handler.handle).toHaveBeenCalledTimes(1);
  });

  it('falls back to x-death header reason when x-last-error is absent', async () => {
    const videoId = '11111111-1111-4111-8111-111111111111';

    await consumer.handleTranscodeDlq(JSON.stringify({ videoId }), {
      properties: {
        headers: {
          'x-death': [{ reason: 'rejected', queue: 'video.transcode.queue' }],
        },
      },
    });

    expect(handler.handle).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId,
        reason:
          'Video transcoding failed permanently in DLQ (reason=rejected, queue=video.transcode.queue)',
        stage: VideoProcessFailureStage.DLQ,
      }),
    );
  });

  it('respects InboxService.executeOnce idempotency (duplicate returns false without invoking handler)', async () => {
    vi.mocked(inboxService.executeOnce).mockResolvedValueOnce(false);
    const videoId = '11111111-1111-4111-8111-111111111111';

    const res = await consumer.handleTranscodeDlq({ videoId });

    expect(res).toBeUndefined();
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it('safely acknowledges unrecoverable malformed JSON and non-UUID poison payloads without calling inboxService', async () => {
    const malformedRes = await consumer.handleTranscodeDlq('not-valid-json{');
    const nonUuidRes = await consumer.handleTranscodeDlq({
      videoId: 'not-a-uuid',
    });

    expect(malformedRes).toBeUndefined();
    expect(nonUuidRes).toBeUndefined();
    expect(inboxService.executeOnce).not.toHaveBeenCalled();
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it('acknowledges when INBOX_MAX_RETRIES_EXCEEDED is thrown to avoid infinite DLQ loop', async () => {
    vi.mocked(inboxService.executeOnce).mockRejectedValueOnce(
      Object.assign(new Error('Max retries'), {
        code: 'INBOX_MAX_RETRIES_EXCEEDED',
      }),
    );

    const res = await consumer.handleTranscodeDlq({
      videoId: '11111111-1111-4111-8111-111111111111',
    });

    expect(res).toBeUndefined();
  });

  it('requeues with Nack(true) on transient database or busy errors', async () => {
    vi.mocked(inboxService.executeOnce).mockRejectedValueOnce(
      Object.assign(new Error('Busy'), { code: 'INBOX_BUSY' }),
    );

    const res = await consumer.handleTranscodeDlq({
      videoId: '11111111-1111-4111-8111-111111111111',
    });

    expect(res).toBeInstanceOf(Nack);
    expect((res as Nack).requeue).toBe(true);
  });
});
