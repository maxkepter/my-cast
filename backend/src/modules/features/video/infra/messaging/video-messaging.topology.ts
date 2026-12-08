import {
  ExchangeType,
  ModuleTopology,
  TransportType,
} from '../../../../core/messaging';
import { PlaylistCreatedEvent } from '../../domain/events/playlist-created.event';
import { VideoAddedToPlaylistEvent } from '../../domain/events/video-added-to-playlist.event';
import { VideoDeletedEvent } from '../../domain/events/video-deleted.event';
import { VideoLikedEvent } from '../../domain/events/video-liked.event';
import { VideoSharedEvent } from '../../domain/events/video-shared.event';
import { VideoUnlikedEvent } from '../../domain/events/video-unliked.event';
import { VideoUpdatedEvent } from '../../domain/events/video-updated.event';
import { VideoUploadedEvent } from '../../domain/events/video-uploaded.event';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';

export const VIDEO_TRANSCODE_DLX = 'video.transcode.dlx';
export const VIDEO_TRANSCODE_DLQ = 'video.transcode.dlq';
export const VIDEO_TRANSCODE_RETRY_2M_QUEUE = 'video.transcode.retry.2m';
export const VIDEO_TRANSCODE_RETRY_5M_QUEUE = 'video.transcode.retry.5m';
export const VIDEO_TRANSCODE_RETRY_10M_QUEUE = 'video.transcode.retry.10m';
export const VIDEO_TRANSCODE_RETRY_30M_QUEUE = 'video.transcode.retry.30m';

const REDIS_STREAM_VIDEO_EVENTS = [
  VideoUpdatedEvent.EVENT_NAME,
  VideoDeletedEvent.EVENT_NAME,
  VideoLikedEvent.EVENT_NAME,
  VideoUnlikedEvent.EVENT_NAME,
  VideoSharedEvent.EVENT_NAME,
  PlaylistCreatedEvent.EVENT_NAME,
  VideoAddedToPlaylistEvent.EVENT_NAME,
  VideoProcessFailedEvent.EVENT_NAME,
] as const;

export const VIDEO_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [
    {
      name: 'video.events',
      type: ExchangeType.TOPIC,
      options: { durable: true },
    },
    {
      name: VIDEO_TRANSCODE_DLX,
      type: ExchangeType.DIRECT,
      options: { durable: true },
    },
  ],
  queues: [
    {
      queueName: 'video.transcode.queue',
      options: {
        durable: true,
        arguments: {
          'x-dead-letter-exchange': 'video.transcode.dlx',
          'x-dead-letter-routing-key': 'video.transcode.dlq',
        },
      },
      queueBindings: [
        {
          exchange: 'video.events',
          routingKey: VideoUploadedEvent.EVENT_NAME,
        },
      ],
    },
    {
      queueName: VIDEO_TRANSCODE_DLQ,
      options: { durable: true },
      queueBindings: [
        { exchange: VIDEO_TRANSCODE_DLX, routingKey: VIDEO_TRANSCODE_DLQ },
      ],
    },
    ...(
      [
        [VIDEO_TRANSCODE_RETRY_2M_QUEUE, 120_000],
        [VIDEO_TRANSCODE_RETRY_5M_QUEUE, 300_000],
        [VIDEO_TRANSCODE_RETRY_10M_QUEUE, 600_000],
        [VIDEO_TRANSCODE_RETRY_30M_QUEUE, 1_800_000],
      ] as const
    ).map(([queueName, ttl]) => ({
      queueName,
      options: {
        durable: true,
        arguments: {
          'x-message-ttl': ttl,
          'x-dead-letter-exchange': 'video.events',
          'x-dead-letter-routing-key': 'video.upload',
        },
      },
      queueBindings: [],
    })),
  ],
  routes: [
    {
      transport: TransportType.RABBITMQ,
      destination: 'video.events',
      eventType: VideoUploadedEvent.EVENT_NAME,
    },
    ...REDIS_STREAM_VIDEO_EVENTS.map((eventType) => ({
      transport: TransportType.REDIS_STREAM,
      destination: eventType,
      eventType,
    })),
  ],
};
