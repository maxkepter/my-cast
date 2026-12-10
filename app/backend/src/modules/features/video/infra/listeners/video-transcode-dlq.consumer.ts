import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  TransportType,
} from '../../../../core/messaging';
import { VideoProcessFailedHandler } from '../../application/handlers/video-process-failed.handler';
import { VideoProcessFailureStage } from '../../domain/enums/video-process-failure-stage.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import {
  VIDEO_TRANSCODE_DLQ,
  VIDEO_TRANSCODE_DLX,
} from '../messaging/video-messaging.topology';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AmqpDlqMessage {
  properties?: {
    headers?: Record<string, unknown>;
    messageId?: string;
  };
}

@Injectable()
export class VideoTranscodeDlqConsumer {
  private readonly logger = new Logger(VideoTranscodeDlqConsumer.name);

  constructor(
    private readonly videoProcessFailedHandler: VideoProcessFailedHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RabbitSubscribe({
    exchange: VIDEO_TRANSCODE_DLX,
    routingKey: VIDEO_TRANSCODE_DLQ,
    queue: VIDEO_TRANSCODE_DLQ,
    queueOptions: { durable: true },
  })
  async handleTranscodeDlq(
    rawMessage: Record<string, unknown> | string,
    amqpMsg?: AmqpDlqMessage,
  ): Promise<void | Nack> {
    let raw: Record<string, unknown>;
    try {
      raw = this.parsePayload(rawMessage);
    } catch (err: unknown) {
      this.logger.error(
        `Acknowledging malformed poison message on ${VIDEO_TRANSCODE_DLQ}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }

    const videoId = typeof raw.videoId === 'string' ? raw.videoId.trim() : '';
    if (!UUID_REGEX.test(videoId)) {
      this.logger.error(
        `Acknowledging unrecoverable non-UUID videoId poison message on ${VIDEO_TRANSCODE_DLQ}: videoId="${videoId}"`,
      );
      return;
    }

    const serializedPayload =
      typeof rawMessage === 'string' ? rawMessage : JSON.stringify(raw);
    const eventId = this.extractEventId(raw, serializedPayload, amqpMsg);
    const headers = amqpMsg?.properties?.headers ?? {};
    const reason = this.extractFailureReason(raw, headers);
    const authorId =
      typeof raw.authorId === 'string' && raw.authorId.trim().length > 0
        ? raw.authorId.trim()
        : undefined;
    const videoKey =
      typeof raw.videoKey === 'string' && raw.videoKey.trim().length > 0
        ? raw.videoKey.trim()
        : undefined;
    const errorCode =
      this.readHeaderString(headers['x-error-code']) ?? 'TRANSCODE_DLQ';

    const event = Object.assign(
      Object.create(
        VideoProcessFailedEvent.prototype,
      ) as VideoProcessFailedEvent,
      {
        id: eventId,
        occuredOn: new Date(),
        videoId,
        reason,
        authorId,
        videoKey,
        errorCode,
        stage: VideoProcessFailureStage.DLQ,
      },
    );

    try {
      await this.inboxService.executeOnce(
        {
          eventId,
          consumer: 'VideoTranscodeDlqConsumer',
          eventType: VideoProcessFailedEvent.EVENT_NAME,
          payload: serializedPayload,
          transport: TransportType.RABBITMQ,
          source: VIDEO_TRANSCODE_DLQ,
        },
        event,
        this.videoProcessFailedHandler,
      );
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined;
      if (code === 'INBOX_MAX_RETRIES_EXCEEDED') {
        this.logger.error(
          `Inbox max retries exceeded for DLQ message videoId=${videoId}, eventId=${eventId}; acknowledging to prevent infinite DLQ loop.`,
        );
        return;
      }
      this.logger.error(
        `Transient error handling DLQ message videoId=${videoId}, eventId=${eventId}; requeuing.`,
        error instanceof Error ? error.stack : String(error),
      );
      return new Nack(true);
    }
  }

  private parsePayload(
    rawMessage: Record<string, unknown> | string,
  ): Record<string, unknown> {
    if (typeof rawMessage === 'string') {
      const parsed: unknown = JSON.parse(rawMessage);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid JSON object payload');
      }
      return parsed as Record<string, unknown>;
    }
    if (
      !rawMessage ||
      typeof rawMessage !== 'object' ||
      Array.isArray(rawMessage)
    ) {
      throw new Error('Invalid object payload');
    }
    return rawMessage;
  }

  private extractFailureReason(
    raw: Record<string, unknown>,
    headers: Record<string, unknown>,
  ): string {
    const lastError = this.readHeaderString(headers['x-last-error']);
    const failedStage = this.readHeaderString(headers['x-failed-stage']);
    if (lastError) {
      return failedStage ? `[${failedStage}] ${lastError}` : lastError;
    }

    if (typeof raw.reason === 'string' && raw.reason.trim().length > 0) {
      return raw.reason.trim();
    }

    const xDeath = headers['x-death'];
    if (Array.isArray(xDeath) && xDeath.length > 0) {
      const latest = xDeath[0] as Record<string, unknown> | undefined;
      const deathReason = this.readHeaderString(latest?.reason);
      const deathQueue = this.readHeaderString(latest?.queue);
      if (deathReason || deathQueue) {
        return `Video transcoding failed permanently in DLQ (${[
          deathReason ? `reason=${deathReason}` : null,
          deathQueue ? `queue=${deathQueue}` : null,
        ]
          .filter(Boolean)
          .join(', ')})`;
      }
    }

    return failedStage
      ? `Video transcoding failed permanently in DLQ (stage=${failedStage})`
      : 'Video transcoding failed permanently (DLQ)';
  }

  private readHeaderString(value: unknown): string | undefined {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    if (Buffer.isBuffer(value)) {
      const trimmed = value.toString('utf8').trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return undefined;
  }

  private extractEventId(
    raw: Record<string, unknown>,
    serializedPayload: string,
    amqpMsg?: AmqpDlqMessage,
  ): string {
    if (typeof raw.id === 'string' && UUID_REGEX.test(raw.id.trim())) {
      return raw.id.trim();
    }
    const msgId = amqpMsg?.properties?.messageId;
    if (typeof msgId === 'string' && UUID_REGEX.test(msgId.trim())) {
      return msgId.trim();
    }
    const hex = createHash('sha256')
      .update(`${VIDEO_TRANSCODE_DLQ}:${serializedPayload}`)
      .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
}
