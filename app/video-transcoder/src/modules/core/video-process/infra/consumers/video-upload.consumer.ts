import {
  AmqpConnection,
  Nack,
  RabbitSubscribe,
} from '@golevelup/nestjs-rabbitmq';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { JobAbortCategory, type JobAbortInfo } from '../../../job-watcher';
import {
  INBOX_SERVICE,
  InboxLeaseLostException,
  type InboxServiceContract,
  TransportType,
} from '../../../messaging';
import {
  StorageClientException,
  StorageConnectionException,
} from '../../../storage';
import { VideoTranscodeException } from '../../../../infra/video-transcode';
import { type VideoProcessStage } from '../../application/interfaces/process-video.usecase';
import { VideoProcessService } from '../../application/services/video-process.service';
import { VideoProcessErrorCode } from '../../domain/enums/video-process-error-code.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';
import { VideoProcessException } from '../../domain/exceptions/video-process.exception';
import { VideoUploadedMessageDto } from '../../dtos/video-uploaded-message.dto';
import {
  VIDEO_EVENTS_EXCHANGE,
  VIDEO_TRANSCODE_DLQ,
  VIDEO_TRANSCODE_DLX,
  VIDEO_TRANSCODE_QUEUE,
  VIDEO_TRANSCODE_QUEUE_ARGUMENTS,
  VIDEO_TRANSCODE_RETRY_10M_QUEUE,
  VIDEO_TRANSCODE_RETRY_2M_QUEUE,
  VIDEO_TRANSCODE_RETRY_30M_QUEUE,
  VIDEO_TRANSCODE_RETRY_5M_QUEUE,
} from '../messaging/video-process.topology';

const CONSUMER_NAME = 'video-transcoder.VideoUploadConsumer';
const LEASE_TTL_SECONDS = 120;
const MAX_INBOX_RETRIES = 7;
const FALLBACK_FAILURE_REASON = 'Video processing failed';
const MAX_FAILURE_REASON_LENGTH = 500;
const MAX_CAUSE_DEPTH = 5;

function* walkErrorChain(error: unknown): Generator<unknown> {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current != null; depth++) {
    yield current;
    current =
      current instanceof Error && 'cause' in current
        ? (current as { cause?: unknown }).cause
        : undefined;
  }
}

function isLeaseLostError(
  error: unknown,
  abortInfo: JobAbortInfo | null,
): boolean {
  if (abortInfo?.code === 'LEASE_LOST') {
    return true;
  }
  for (const item of walkErrorChain(error)) {
    if (item instanceof InboxLeaseLostException) {
      return true;
    }
  }
  return false;
}

function isPermanentStorage4xx(error: unknown): boolean {
  if (error instanceof StorageConnectionException) {
    return false;
  }
  if (error instanceof StorageClientException) {
    return (
      typeof error.statusCode === 'number' &&
      error.statusCode >= 400 &&
      error.statusCode < 500 &&
      error.statusCode !== 429
    );
  }
  return false;
}

function isPermanentFailure(error: unknown): boolean {
  for (const item of walkErrorChain(error)) {
    if (isPermanentStorage4xx(item)) {
      return true;
    }
    if (
      item instanceof VideoTranscodeException &&
      (item.code === 'INVALID_MEDIA' || item.code === 'PROBE_FAILED')
    ) {
      return true;
    }
    if (
      item instanceof VideoProcessException &&
      (item.code === VideoProcessErrorCode.INVALID_MEDIA ||
        item.code === VideoProcessErrorCode.PROBE_FAILED ||
        item.code === VideoProcessErrorCode.INVALID_MESSAGE)
    ) {
      return true;
    }
  }
  return false;
}

function mapErrorCode(error: unknown): VideoProcessErrorCode {
  for (const item of walkErrorChain(error)) {
    if (item instanceof VideoProcessException) {
      return item.code;
    }
    if (item instanceof VideoTranscodeException) {
      if (item.code === 'INVALID_MEDIA') {
        return VideoProcessErrorCode.INVALID_MEDIA;
      }
      if (item.code === 'PROBE_FAILED') {
        return VideoProcessErrorCode.PROBE_FAILED;
      }
      return VideoProcessErrorCode.TRANSCODE_FAILED;
    }
  }
  return VideoProcessErrorCode.UNKNOWN;
}

function sanitizeFailureReason(error: unknown): string {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';

  const sanitized = rawMessage
    .replace(/\r?\n\s*at\s+[\s\S]*/g, '')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\?[^\s]*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized) {
    return FALLBACK_FAILURE_REASON;
  }

  return sanitized.slice(0, MAX_FAILURE_REASON_LENGTH);
}

@Injectable()
export class VideoUploadConsumer {
  private readonly logger = new Logger(VideoUploadConsumer.name);

  constructor(
    @Inject(INBOX_SERVICE) private readonly inbox: InboxServiceContract,
    private readonly videoProcessService: VideoProcessService,
    @Optional() private readonly amqpConnection?: AmqpConnection,
  ) {}

  @RabbitSubscribe({
    exchange: VIDEO_EVENTS_EXCHANGE,
    routingKey: VideoUploadedEvent.EVENT_NAME,
    queue: VIDEO_TRANSCODE_QUEUE,
    queueOptions: { durable: true, arguments: VIDEO_TRANSCODE_QUEUE_ARGUMENTS },
  })
  async handleVideoUpload(raw: unknown): Promise<Nack | void> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      this.logger.warn('Invalid video upload message');
      return new Nack(false);
    }

    const dto = plainToInstance(VideoUploadedMessageDto, raw);
    if ((await validate(dto, { whitelist: true })).length > 0) {
      this.logger.warn('Invalid video upload message');
      return new Nack(false);
    }

    const event = VideoUploadedEvent.deserialize(
      raw as Record<string, unknown>,
    );

    const claim = await this.inbox.claimWithLease(
      {
        eventId: dto.id,
        consumer: CONSUMER_NAME,
        eventType: VideoUploadedEvent.EVENT_NAME,
        payload: JSON.stringify(raw),
        transport: TransportType.RABBITMQ,
        source: VIDEO_EVENTS_EXCHANGE,
      },
      {
        leaseTtlSeconds: LEASE_TTL_SECONDS,
        maxRetries: MAX_INBOX_RETRIES,
      },
    );

    if (claim.status === 'PROCESSED') {
      this.logger.log('Duplicate video upload message skipped');
      return;
    }

    if (claim.status === 'BUSY_ACTIVE_LEASE') {
      try {
        await this.publishToRetryQueue(VIDEO_TRANSCODE_RETRY_2M_QUEUE, raw, {
          'x-retry-count': claim.retryCount,
        });
      } catch {
        this.logger.error('Failed to defer busy lease message to retry queue');
        return new Nack(true);
      }
      return;
    }

    if (claim.status === 'EXHAUSTED') {
      const reason = 'Max inbox retries exceeded';
      const marked = await this.inbox.markExhausted(
        dto.id,
        CONSUMER_NAME,
        reason,
      );
      if (marked) {
        try {
          await this.publishToDlq(raw, {
            'x-failed-stage': 'DLQ',
            'x-last-error': reason,
            'x-error-code': 'MAX_RETRIES_EXCEEDED',
          });
        } catch {
          this.logger.error('Failed to publish exhausted message to DLQ');
          return new Nack(true);
        }
      }
      return;
    }

    const attemptId = claim.attemptId;
    if (!attemptId) {
      this.logger.error('Missing attemptId on claimed inbox lease');
      return new Nack(false);
    }

    try {
      await this.videoProcessService.processAttempt(event, {
        eventId: dto.id,
        consumer: CONSUMER_NAME,
        attemptId,
        isRetry: claim.status === 'CLAIMED_RETRY',
        retryCount: claim.retryCount,
      });
      return;
    } catch (error) {
      const metadata = error as {
        stage?: VideoProcessStage;
        abortInfo?: JobAbortInfo | null;
      };
      const abortInfo = metadata?.abortInfo ?? null;
      const failedStage: VideoProcessStage = metadata?.stage ?? 'TRANSCODE';
      const sanitizedReason = sanitizeFailureReason(error);
      const errorCode = mapErrorCode(error);

      // E1: Zombie / Lost Lease — silent ACK, zero DB or queue mutation
      if (isLeaseLostError(error, abortInfo)) {
        this.logger.warn(
          `Zombie attempt ignored after lease loss for event ${dto.id}`,
        );
        return;
      }

      // E2: AMQP Disconnected — best-effort release without crashing
      if (abortInfo?.code === 'AMQP_DISCONNECTED') {
        await this.inbox
          .markFailedReleaseLease(
            dto.id,
            CONSUMER_NAME,
            attemptId,
            sanitizedReason,
          )
          .catch(() => undefined);
        this.logger.warn(
          `Released lease safely after AMQP disconnect for event ${dto.id}`,
        );
        return;
      }

      // E3: Permanent 4xx / Invalid Media — terminal outbox failure, no retry, no DLQ
      if (isPermanentFailure(error)) {
        await this.inbox.failTerminalWithOutbox({
          eventId: dto.id,
          consumer: CONSUMER_NAME,
          attemptId,
          error: sanitizedReason,
          events: [
            new VideoProcessFailedEvent(
              event.videoId,
              sanitizedReason,
              event.authorId,
              event.videoKey,
              errorCode,
              failedStage,
            ),
          ],
        });
        return;
      }

      // E4: Dynamic T_max exceeded OR retryCount >= 7 -> markExhausted + DLQ
      const isDurationExceeded =
        abortInfo?.category === JobAbortCategory.EXECUTION_BUDGET_EXCEEDED ||
        abortInfo?.category === JobAbortCategory.HARD_MAX_DURATION_EXCEEDED;

      if (isDurationExceeded || claim.retryCount >= MAX_INBOX_RETRIES) {
        const dlqErrorCode = isDurationExceeded
          ? 'MAX_DURATION_EXCEEDED'
          : errorCode;
        const marked = await this.inbox.markExhausted(
          dto.id,
          CONSUMER_NAME,
          sanitizedReason,
          attemptId,
        );
        if (marked) {
          try {
            await this.publishToDlq(raw, {
              'x-failed-stage': failedStage,
              'x-last-error': sanitizedReason,
              'x-error-code': dlqErrorCode,
            });
          } catch {
            this.logger.error('Failed to publish terminal attempt to DLQ');
            return new Nack(true);
          }
        }
        return;
      }

      // E5: Transient failure with remaining retries -> release lease + delay retry ladder
      const released = await this.inbox.markFailedReleaseLease(
        dto.id,
        CONSUMER_NAME,
        attemptId,
        sanitizedReason,
      );
      if (released) {
        const retryQueue = this.resolveRetryQueue(claim.retryCount);
        try {
          await this.publishToRetryQueue(retryQueue, raw, {
            'x-retry-count': claim.retryCount,
            'x-failed-stage': failedStage,
            'x-last-error': sanitizedReason,
          });
        } catch {
          this.logger.error(`Failed to publish retry message to ${retryQueue}`);
          return new Nack(true);
        }
      }
      return;
    }
  }

  private resolveRetryQueue(retryCount: number): string {
    if (retryCount <= 1) {
      return VIDEO_TRANSCODE_RETRY_2M_QUEUE;
    }
    if (retryCount <= 3) {
      return VIDEO_TRANSCODE_RETRY_5M_QUEUE;
    }
    if (retryCount <= 5) {
      return VIDEO_TRANSCODE_RETRY_10M_QUEUE;
    }
    return VIDEO_TRANSCODE_RETRY_30M_QUEUE;
  }

  private async publishToRetryQueue(
    queue: string,
    payload: unknown,
    headers: Record<string, unknown>,
  ): Promise<void> {
    if (!this.amqpConnection) {
      throw new Error('AmqpConnection is not available');
    }
    await this.amqpConnection.publish('', queue, payload, {
      persistent: true,
      headers,
    });
  }

  private async publishToDlq(
    payload: unknown,
    headers: Record<string, unknown>,
  ): Promise<void> {
    if (!this.amqpConnection) {
      throw new Error('AmqpConnection is not available');
    }
    await this.amqpConnection.publish(
      VIDEO_TRANSCODE_DLX,
      VIDEO_TRANSCODE_DLQ,
      payload,
      {
        persistent: true,
        headers,
      },
    );
  }
}
