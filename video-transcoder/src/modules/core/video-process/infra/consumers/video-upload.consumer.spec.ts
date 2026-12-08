import 'reflect-metadata';
import { type AmqpConnection, Nack } from '@golevelup/nestjs-rabbitmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JobAbortCategory } from '../../../job-watcher';
import {
  InboxLeaseLostException,
  type InboxServiceContract,
  TransportType,
} from '../../../messaging';
import {
  StorageClientException,
  StorageConnectionException,
} from '../../../storage';
import { VideoTranscodeException } from '../../../../infra/video-transcode';
import { VideoProcessService } from '../../application/services/video-process.service';
import { VideoProcessErrorCode } from '../../domain/enums/video-process-error-code.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';
import { VideoProcessException } from '../../domain/exceptions/video-process.exception';
import {
  VIDEO_TRANSCODE_DLQ,
  VIDEO_TRANSCODE_DLX,
  VIDEO_TRANSCODE_RETRY_10M_QUEUE,
  VIDEO_TRANSCODE_RETRY_2M_QUEUE,
  VIDEO_TRANSCODE_RETRY_30M_QUEUE,
  VIDEO_TRANSCODE_RETRY_5M_QUEUE,
} from '../messaging/video-process.topology';
import { VideoUploadConsumer } from './video-upload.consumer';

const message = {
  id: '6f1c1e9a-2b7d-4c55-9f31-0b8f3c7a1d20',
  occuredOn: '2026-11-27T09:00:00.000Z',
  videoId: 'c0a8012e-0000-4000-8000-000000000001',
  authorId: 'c0a8012e-0000-4000-8000-0000000000aa',
  videoKey: 'videos/c0a8012e-0000-4000-8000-000000000001/source.mp4',
  isSuccess: true,
  thumbnailKey: null,
  nodeId: 'node-1',
};

describe('VideoUploadConsumer', () => {
  let processAttempt: ReturnType<typeof vi.fn>;
  let claimWithLease: ReturnType<typeof vi.fn>;
  let markFailedReleaseLease: ReturnType<typeof vi.fn>;
  let markExhausted: ReturnType<typeof vi.fn>;
  let failTerminalWithOutbox: ReturnType<typeof vi.fn>;
  let publish: ReturnType<typeof vi.fn>;
  let service: VideoProcessService;
  let consumer: VideoUploadConsumer;

  beforeEach(() => {
    processAttempt = vi.fn().mockResolvedValue({
      masterPlaylistKey: `videos/${message.videoId}/hls/master.m3u8`,
      renditions: ['720p'],
    });
    service = { processAttempt } as unknown as VideoProcessService;

    claimWithLease = vi.fn().mockResolvedValue({
      status: 'CLAIMED_NEW',
      inboxId: 'inbox-1',
      attemptId: 'attempt-1',
      retryCount: 0,
    });
    markFailedReleaseLease = vi.fn().mockResolvedValue(true);
    markExhausted = vi.fn().mockResolvedValue(true);
    failTerminalWithOutbox = vi.fn().mockResolvedValue(true);
    publish = vi.fn().mockResolvedValue(undefined);

    consumer = new VideoUploadConsumer(
      {
        claimWithLease,
        markFailedReleaseLease,
        markExhausted,
        failTerminalWithOutbox,
      } as unknown as InboxServiceContract,
      service,
      { publish } as unknown as AmqpConnection,
    );
  });

  it('claims new lease, delegates to processAttempt, and ACKs', async () => {
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();

    expect(claimWithLease).toHaveBeenCalledWith(
      {
        eventId: message.id,
        consumer: 'video-transcoder.VideoUploadConsumer',
        eventType: 'video.upload',
        payload: JSON.stringify(message),
        transport: TransportType.RABBITMQ,
        source: 'video.events',
      },
      { leaseTtlSeconds: 120, maxRetries: 7 },
    );

    expect(processAttempt).toHaveBeenCalledWith(
      expect.any(VideoUploadedEvent),
      {
        eventId: message.id,
        consumer: 'video-transcoder.VideoUploadConsumer',
        attemptId: 'attempt-1',
        isRetry: false,
        retryCount: 0,
      },
    );
  });

  it('passes isRetry=true when claimWithLease returns CLAIMED_RETRY', async () => {
    claimWithLease.mockResolvedValueOnce({
      status: 'CLAIMED_RETRY',
      inboxId: 'inbox-1',
      attemptId: 'attempt-2',
      retryCount: 2,
    });

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(processAttempt).toHaveBeenCalledWith(
      expect.any(VideoUploadedEvent),
      {
        eventId: message.id,
        consumer: 'video-transcoder.VideoUploadConsumer',
        attemptId: 'attempt-2',
        isRetry: true,
        retryCount: 2,
      },
    );
  });

  it('ACKs PROCESSED duplicates without invoking processAttempt', async () => {
    claimWithLease.mockResolvedValueOnce({
      status: 'PROCESSED',
      retryCount: 0,
    });

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(processAttempt).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('defers BUSY_ACTIVE_LEASE to retry.2m without incrementing retryCount', async () => {
    claimWithLease.mockResolvedValueOnce({
      status: 'BUSY_ACTIVE_LEASE',
      retryCount: 3,
    });

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(processAttempt).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledWith(
      '',
      VIDEO_TRANSCODE_RETRY_2M_QUEUE,
      message,
      {
        persistent: true,
        headers: { 'x-retry-count': 3 },
      },
    );
  });

  it('marks EXHAUSTED claim and publishes to DLQ with MAX_RETRIES_EXCEEDED', async () => {
    claimWithLease.mockResolvedValueOnce({
      status: 'EXHAUSTED',
      retryCount: 7,
    });

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(processAttempt).not.toHaveBeenCalled();
    expect(markExhausted).toHaveBeenCalledWith(
      message.id,
      'video-transcoder.VideoUploadConsumer',
      'Max inbox retries exceeded',
    );
    expect(publish).toHaveBeenCalledWith(
      VIDEO_TRANSCODE_DLX,
      VIDEO_TRANSCODE_DLQ,
      message,
      {
        persistent: true,
        headers: {
          'x-failed-stage': 'DLQ',
          'x-last-error': 'Max inbox retries exceeded',
          'x-error-code': 'MAX_RETRIES_EXCEEDED',
        },
      },
    );
  });

  it.each([
    null,
    [],
    {},
    { ...message, videoId: 'video-1' },
    { ...message, videoId: 'not-a-uuid' },
    { ...message, videoKey: '../secret' },
    { ...message, id: 'invalid' },
  ])(
    'rejects invalid payload (including non-UUID videoId) with Nack(false): %j',
    async (raw) => {
      const result = await consumer.handleVideoUpload(raw);
      expect(result).toBeInstanceOf(Nack);
      expect(result).toMatchObject({ requeue: false });
      expect(claimWithLease).not.toHaveBeenCalled();
      expect(processAttempt).not.toHaveBeenCalled();
    },
  );

  it('E1: silent ACK on InboxLeaseLostException or LEASE_LOST without mutating DB or queues', async () => {
    processAttempt.mockRejectedValueOnce(
      new InboxLeaseLostException(message.id, 'consumer'),
    );
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(markFailedReleaseLease).not.toHaveBeenCalled();
    expect(markExhausted).not.toHaveBeenCalled();
    expect(failTerminalWithOutbox).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('E2: best-effort release lease and ACK safely on AMQP_DISCONNECTED', async () => {
    const err = Object.assign(new Error('channel closed'), {
      stage: 'TRANSCODE',
      abortInfo: {
        category: JobAbortCategory.EXTERNAL_ABORT,
        code: 'AMQP_DISCONNECTED',
        abortedAt: Date.now(),
      },
    });
    processAttempt.mockRejectedValueOnce(err);

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(markFailedReleaseLease).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
  });

  it('E3: routes permanent 4xx StorageClientException and INVALID_MEDIA to failTerminalWithOutbox without retry or DLQ', async () => {
    const storage404 = Object.assign(
      new VideoProcessException(
        'Not found',
        VideoProcessErrorCode.UPLOAD_FAILED,
        new StorageClientException('Bucket object missing', 404),
      ),
      { stage: 'UPLOAD' },
    );
    processAttempt.mockRejectedValueOnce(storage404);

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(failTerminalWithOutbox).toHaveBeenCalledTimes(1);
    const failCall = failTerminalWithOutbox.mock.calls[0][0];
    expect(failCall.events[0]).toBeInstanceOf(VideoProcessFailedEvent);
    expect(failCall.events[0]).toMatchObject({
      videoId: message.videoId,
      errorCode: VideoProcessErrorCode.UPLOAD_FAILED,
      stage: 'UPLOAD',
    });
    expect(publish).not.toHaveBeenCalled();

    const invalidMedia = Object.assign(
      new VideoTranscodeException('Bad stream', 'INVALID_MEDIA'),
      { stage: 'TRANSCODE' },
    );
    processAttempt.mockRejectedValueOnce(invalidMedia);
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(failTerminalWithOutbox).toHaveBeenCalledTimes(2);
    expect(failTerminalWithOutbox.mock.calls[1][0].events[0]).toMatchObject({
      errorCode: VideoProcessErrorCode.INVALID_MEDIA,
      stage: 'TRANSCODE',
    });
  });

  it('E5: treats StorageConnectionException and 429 StorageClientException as transient (NOT 4xx permanent)', async () => {
    const connErr = Object.assign(
      new VideoProcessException(
        'Connection reset',
        VideoProcessErrorCode.UPLOAD_FAILED,
        new StorageConnectionException('ECONNRESET'),
      ),
      { stage: 'UPLOAD' },
    );
    processAttempt.mockRejectedValueOnce(connErr);

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(failTerminalWithOutbox).not.toHaveBeenCalled();
    expect(markFailedReleaseLease).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      '',
      VIDEO_TRANSCODE_RETRY_2M_QUEUE,
      message,
      expect.objectContaining({
        persistent: true,
        headers: expect.objectContaining({
          'x-retry-count': 0,
          'x-failed-stage': 'UPLOAD',
        }),
      }),
    );

    const rateLimitErr = Object.assign(
      new VideoProcessException(
        'Too many requests',
        VideoProcessErrorCode.UPLOAD_FAILED,
        new StorageClientException('Rate limited', 429),
      ),
      { stage: 'UPLOAD' },
    );
    processAttempt.mockRejectedValueOnce(rateLimitErr);
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(failTerminalWithOutbox).not.toHaveBeenCalled();
    expect(markFailedReleaseLease).toHaveBeenCalledTimes(2);
  });

  it.each([
    [0, VIDEO_TRANSCODE_RETRY_2M_QUEUE],
    [1, VIDEO_TRANSCODE_RETRY_2M_QUEUE],
    [2, VIDEO_TRANSCODE_RETRY_5M_QUEUE],
    [3, VIDEO_TRANSCODE_RETRY_5M_QUEUE],
    [4, VIDEO_TRANSCODE_RETRY_10M_QUEUE],
    [5, VIDEO_TRANSCODE_RETRY_10M_QUEUE],
    [6, VIDEO_TRANSCODE_RETRY_30M_QUEUE],
  ])(
    'E5: routes transient retryCount=%i to %s',
    async (retryCount, expectedQueue) => {
      claimWithLease.mockResolvedValueOnce({
        status: 'CLAIMED_RETRY',
        inboxId: 'inbox-1',
        attemptId: 'attempt-x',
        retryCount,
      });
      processAttempt.mockRejectedValueOnce(
        Object.assign(new Error('transient error'), { stage: 'TRANSCODE' }),
      );

      expect(await consumer.handleVideoUpload(message)).toBeUndefined();
      expect(publish).toHaveBeenCalledWith(
        '',
        expectedQueue,
        message,
        expect.objectContaining({
          persistent: true,
          headers: expect.objectContaining({ 'x-retry-count': retryCount }),
        }),
      );
    },
  );

  it('E4: routes EXECUTION_BUDGET_EXCEEDED or retryCount >= 7 to markExhausted + DLQ', async () => {
    const budgetErr = Object.assign(new Error('T_max exceeded'), {
      stage: 'TRANSCODE',
      abortInfo: {
        category: JobAbortCategory.EXECUTION_BUDGET_EXCEEDED,
        abortedAt: Date.now(),
      },
    });
    processAttempt.mockRejectedValueOnce(budgetErr);

    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(markExhausted).toHaveBeenCalledWith(
      message.id,
      'video-transcoder.VideoUploadConsumer',
      'T_max exceeded',
      'attempt-1',
    );
    expect(publish).toHaveBeenCalledWith(
      VIDEO_TRANSCODE_DLX,
      VIDEO_TRANSCODE_DLQ,
      message,
      {
        persistent: true,
        headers: {
          'x-failed-stage': 'TRANSCODE',
          'x-last-error': 'T_max exceeded',
          'x-error-code': 'MAX_DURATION_EXCEEDED',
        },
      },
    );
  });

  it('blocks duplicate retry/DLQ publish when markFailedReleaseLease or markExhausted returns false', async () => {
    markFailedReleaseLease.mockResolvedValueOnce(false);
    processAttempt.mockRejectedValueOnce(new Error('transient'));
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(publish).not.toHaveBeenCalled();

    markExhausted.mockResolvedValueOnce(false);
    claimWithLease.mockResolvedValueOnce({
      status: 'CLAIMED_RETRY',
      inboxId: 'inbox-1',
      attemptId: 'attempt-7',
      retryCount: 7,
    });
    processAttempt.mockRejectedValueOnce(new Error('exhausted'));
    expect(await consumer.handleVideoUpload(message)).toBeUndefined();
    expect(publish).not.toHaveBeenCalled();
  });

  it('returns Nack(true) when broker publish fails on transient retry', async () => {
    processAttempt.mockRejectedValueOnce(new Error('transient'));
    publish.mockRejectedValueOnce(new Error('AMQP write failed'));

    const result = await consumer.handleVideoUpload(message);
    expect(result).toBeInstanceOf(Nack);
    expect(result).toMatchObject({ requeue: true });
  });
});
