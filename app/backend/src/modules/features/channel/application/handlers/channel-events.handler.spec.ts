import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateDefaultChannelHandler } from './create-default-channel.handler';
import { DecrementChannelVideoCountHandler } from './decrement-channel-video-count.handler';
import { IncrementChannelVideoCountHandler } from './increment-channel-video-count.handler';
import { SyncChannelAvatarHandler } from './sync-channel-avatar.handler';
import { ChannelService } from '../services/channel.service';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';

describe('Channel EventHandlers', () => {
  let createDefaultChannelHandler: CreateDefaultChannelHandler;
  let syncChannelAvatarHandler: SyncChannelAvatarHandler;
  let incrementVideoCountHandler: IncrementChannelVideoCountHandler;
  let decrementVideoCountHandler: DecrementChannelVideoCountHandler;
  let channelService: {
    createDefaultChannelForUser: ReturnType<typeof vi.fn>;
    syncAvatarFromUser: ReturnType<typeof vi.fn>;
    adjustVideoCount: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    channelService = {
      createDefaultChannelForUser: vi.fn().mockResolvedValue({}),
      syncAvatarFromUser: vi.fn().mockResolvedValue(undefined),
      adjustVideoCount: vi.fn().mockResolvedValue(undefined),
    };
    const svc = channelService as unknown as ChannelService;
    createDefaultChannelHandler = new CreateDefaultChannelHandler(svc);
    syncChannelAvatarHandler = new SyncChannelAvatarHandler(svc);
    incrementVideoCountHandler = new IncrementChannelVideoCountHandler(svc);
    decrementVideoCountHandler = new DecrementChannelVideoCountHandler(svc);
  });

  it('provisions default channel on UserCreatedEvent', async () => {
    const event = new UserCreatedEvent(
      'user-1',
      'a@b.com',
      'Alice',
      'alice_cast',
    );

    await createDefaultChannelHandler.handle(event);

    expect(channelService.createDefaultChannelForUser).toHaveBeenCalledWith({
      userId: 'user-1',
      displayName: 'Alice',
      userName: 'alice_cast',
      email: 'a@b.com',
    });
  });

  it('syncs channel avatar on UserUpdatedEvent when avatar is defined', async () => {
    const event = new UserUpdatedEvent(
      'user-1',
      'Alice',
      'https://cdn.example.com/avatar.png',
    );

    await syncChannelAvatarHandler.handle(event);

    expect(channelService.syncAvatarFromUser).toHaveBeenCalledWith(
      'user-1',
      'https://cdn.example.com/avatar.png',
    );
  });

  it('increments video count on VideoProcessCompletedEvent', async () => {
    const event = new VideoProcessCompletedEvent({
      videoId: 'vid-1',
      authorId: 'user-1',
      videoKey: 'v.mp4',
      masterPlaylistKey: 'm.m3u8',
      thumbnailKey: 't.jpg',
      storyboardVttKey: 's.vtt',
      storyboardSpriteKeys: [],
      previewKey: 'p.mp4',
      renditions: ['720p'],
      duration: 60,
      width: 1280,
      height: 720,
    });

    await incrementVideoCountHandler.handle(event);

    expect(channelService.adjustVideoCount).toHaveBeenCalledWith('user-1', 1);
  });

  it('decrements video count on VideoDeletedEvent', async () => {
    const event = new VideoDeletedEvent('vid-1', 'user-1');

    await decrementVideoCountHandler.handle(event);

    expect(channelService.adjustVideoCount).toHaveBeenCalledWith('user-1', -1);
  });

  it('rethrows errors for MessagingModule retry/DLQ handling', async () => {
    channelService.createDefaultChannelForUser.mockRejectedValue(
      new Error('DB down'),
    );
    const event = new UserCreatedEvent('user-1', 'a@b.com', 'Alice', 'alice');

    await expect(createDefaultChannelHandler.handle(event)).rejects.toThrow(
      'DB down',
    );
  });
});
