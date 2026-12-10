import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { DataSource, EntityManager } from 'typeorm';
import { VideoWebhookController } from './video-webhook.controller';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import type {
  OutboxRes,
  QueueServiceContract,
} from '../../../../core/messaging';
import type { StorageContract } from '../../../../core/storage';
import { MockStorageContract } from '../../../../core/storage/contracts/mock/storage.contract.mock';

describe('VideoWebhookController', () => {
  let controller: VideoWebhookController;
  let mockVideoRepo: any;
  let mockQueuePublish: ReturnType<
    typeof vi.fn<QueueServiceContract['publish']>
  >;
  let mockQueueService: QueueServiceContract;
  let mockStorageContract: StorageContract;
  let mockTxExecute: ReturnType<typeof vi.fn>;
  let mockEm: EntityManager;
  let mockDataSource: DataSource;

  beforeEach(() => {
    mockVideoRepo = {
      findOne: vi.fn(),
      save: vi.fn().mockImplementation((v) => Promise.resolve(v)),
    };
    mockQueuePublish = vi
      .fn<QueueServiceContract['publish']>()
      .mockResolvedValue([
        {
          id: 'outbox-1',
          eventId: 'evt-1',
          eventType: 'video.upload',
        } as OutboxRes,
      ]);
    mockQueueService = {
      publish: mockQueuePublish,
      publishMany: vi.fn().mockResolvedValue([]),
    };
    mockStorageContract = {
      ...MockStorageContract,
      confirmFolderUpload: vi.fn(MockStorageContract.confirmFolderUpload),
    };
    mockTxExecute = vi.fn().mockResolvedValue({ affected: 1 });
    const mockQb = {
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      execute: mockTxExecute,
    };
    mockEm = {
      getRepository: vi.fn().mockReturnValue({
        createQueryBuilder: vi.fn().mockReturnValue(mockQb),
      }),
    } as unknown as EntityManager;
    mockDataSource = {
      transaction: vi.fn(async (cb: (em: EntityManager) => Promise<unknown>) =>
        cb(mockEm),
      ),
    } as unknown as DataSource;

    controller = new VideoWebhookController(
      mockVideoRepo,
      mockQueueService,
      mockStorageContract,
      mockDataSource,
    );
  });

  // 1. Direct Payload Success (với nodeId)
  it('1. Direct Payload Success (with nodeId): confirms folder, propagates pinned nodeId, and publishes event', async () => {
    const videoId = '11111111-1111-4111-8111-111111111101';
    const expectedFolderKey = VideoStorageKeys.for(videoId).folderKey;
    const video = {
      videoId,
      authorId: 'user-001',
      videoFile: 'raw/videos/user-1/vid-101.mp4',
      videoStatus: VideoStatus.UPLOADING,
      thumbnail: 'thumb.jpg',
    };
    mockVideoRepo.findOne.mockResolvedValue(video);
    vi.mocked(mockStorageContract.confirmFolderUpload).mockResolvedValueOnce({
      folderKey: expectedFolderKey,
      nodeId: 'pinned-node-01',
      etag: 'etag-101',
      totalBytes: 2048,
    });

    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: {
            bucket: { name: 'mycast-raw-videos' },
            object: { key: 'raw/videos/user-1/vid-101.mp4' },
          },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(
      'node-sg-01',
      payload,
    );

    expect(res).toEqual({ processed: 1, ignored: 0 });
    expect(mockStorageContract.confirmFolderUpload).toHaveBeenCalledWith({
      folderKey: expectedFolderKey,
      requiredKeys: ['raw/videos/user-1/vid-101.mp4', 'thumb.jpg'],
    });
    expect(video.videoStatus).toBe(VideoStatus.UPLOADED);
    expect(mockQueuePublish).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId,
        authorId: 'user-001',
        videoKey: 'raw/videos/user-1/vid-101.mp4',
        isSuccess: true,
        thumbnailKey: 'thumb.jpg',
        nodeId: 'pinned-node-01',
      }),
      undefined,
      mockEm,
    );
  });

  // 2. AWS SNS Wrapper Success (JSON Message)
  it('2. AWS SNS Wrapper Success: unescapes stringified Message and processes records', async () => {
    const videoId = '11111111-1111-4111-8111-111111111102';
    const video = {
      videoId,
      authorId: 'user-002',
      videoFile: 'raw/videos/test.mp4',
      videoStatus: VideoStatus.UPLOADING,
      thumbnail: null,
    };
    mockVideoRepo.findOne.mockResolvedValue(video);

    const innerPayload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:CompleteMultipartUpload',
          s3: {
            bucket: { name: 'mycast-raw-videos' },
            object: { key: 'raw/videos/test.mp4' },
          },
        },
      ],
    };

    const snsPayload = {
      Type: 'Notification',
      MessageId: 'sns-msg-001',
      TopicArn: 'arn:aws:sns:ap-southeast-1:123456789012:s3-upload-topic',
      Message: JSON.stringify(innerPayload),
    };

    const res = await controller.handleS3EventNotification(
      'node-us-01',
      snsPayload,
    );

    expect(res).toEqual({ processed: 1, ignored: 0 });
    expect(video.videoStatus).toBe(VideoStatus.UPLOADED);
    expect(mockQueuePublish).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId,
        nodeId: 'mock-node-1',
      }),
      undefined,
      mockEm,
    );
  });

  // 3. AWS SNS SubscriptionConfirmation
  it('3. AWS SNS SubscriptionConfirmation: confirms subscription without processing records', async () => {
    const payload = {
      Type: 'SubscriptionConfirmation',
      TopicArn: 'arn:aws:sns:ap-southeast-1:123456789012:s3-upload-topic',
      SubscribeURL:
        'https://sns.ap-southeast-1.amazonaws.com/?Action=ConfirmSubscription&TopicArn=...',
    };

    const res = await controller.handleS3EventNotification(
      'node-sg-01',
      payload,
    );

    expect(res).toEqual({
      processed: 0,
      ignored: 0,
      status: 'SubscriptionConfirmed',
    });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 4. SNS Malformed JSON (syntax error handling)
  it('4. SNS Malformed JSON: gracefully handles invalid JSON in Message without crashing', async () => {
    const payload = {
      Type: 'Notification',
      Message: 'invalid-json-string{',
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 0 });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 5. Transcoder Artifacts Filter
  it('5. Transcoder Artifacts Filter: ignores hls, chunks, previews, thumbnails, and manifest files', async () => {
    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'transcoded/hls/vid-101/master.m3u8' } },
        },
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'chunks/vid-101/chunk_0.ts' } },
        },
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'previews/vid-101/storyboard/sheet.mpd' } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 3 });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 6. Non-Video Extension Filter
  it('6. Non-Video Extension Filter: ignores non-whitelisted file extensions', async () => {
    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'uploads/document.pdf' } },
        },
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'uploads/archive.zip' } },
        },
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'uploads/cover.png' } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 3 });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 7. Non-ObjectCreated Event Filter
  it('7. Non-ObjectCreated Event Filter: ignores events other than s3:ObjectCreated:*', async () => {
    const payload = {
      Records: [
        {
          eventName: 's3:ObjectRemoved:Delete',
          s3: { object: { key: 'raw/videos/test.mp4' } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 1 });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 8. Missing Key in Record
  it('8. Missing Key in Record: ignores records missing object key', async () => {
    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: {},
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 1 });
    expect(mockVideoRepo.findOne).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 9. No Pending Video in DB
  it('9. No Pending Video in DB: ignores record when no matching video is found', async () => {
    mockVideoRepo.findOne.mockResolvedValue(null);

    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: 'raw/videos/notfound.mp4' } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 1 });
    expect(mockVideoRepo.findOne).toHaveBeenCalled();
    expect(mockVideoRepo.save).not.toHaveBeenCalled();
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });

  // 10. URL Encoded Key Handling
  it('10. URL Encoded Key Handling: properly decodes plus signs and percent encodings', async () => {
    const rawKey = 'raw/videos/test+video%20name.mp4';
    const decodedKey = 'raw/videos/test video name.mp4';
    const videoId = '11111111-1111-4111-8111-111111111103';

    const video = {
      videoId,
      authorId: 'user-003',
      videoFile: decodedKey,
      videoStatus: VideoStatus.UPLOADING,
      thumbnail: null,
    };
    mockVideoRepo.findOne.mockResolvedValue(video);

    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: rawKey } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 1, ignored: 0 });
    expect(mockVideoRepo.findOne).toHaveBeenCalledWith({
      where: [
        { videoFile: decodedKey, videoStatus: VideoStatus.UPLOADING },
        { videoFile: rawKey, videoStatus: VideoStatus.UPLOADING },
      ],
    });
    expect(mockQueuePublish).toHaveBeenCalledWith(
      expect.objectContaining({
        videoId,
        videoKey: decodedKey,
        nodeId: 'mock-node-1',
      }),
      undefined,
      mockEm,
    );
  });

  // 11. Idempotent Concurrent Webhook
  it('11. Idempotent Concurrent Webhook: ignores record when atomic UPLOADING -> UPLOADED affects 0 rows', async () => {
    const videoId = '11111111-1111-4111-8111-111111111104';
    const videoKey = VideoStorageKeys.for(videoId).sourceVideoKey('.mp4');
    const video = {
      videoId,
      authorId: 'user-004',
      videoFile: videoKey,
      videoStatus: VideoStatus.UPLOADING,
      thumbnail: null,
    };
    mockVideoRepo.findOne.mockResolvedValue(video);
    mockTxExecute.mockResolvedValueOnce({ affected: 0 });

    const payload = {
      Records: [
        {
          eventName: 's3:ObjectCreated:Put',
          s3: { object: { key: videoKey } },
        },
      ],
    };

    const res = await controller.handleS3EventNotification(undefined, payload);

    expect(res).toEqual({ processed: 0, ignored: 1 });
    expect(mockQueuePublish).not.toHaveBeenCalled();
  });
});
