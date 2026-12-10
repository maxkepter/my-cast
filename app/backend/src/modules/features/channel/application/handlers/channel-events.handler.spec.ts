import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelEventsHandler } from './channel-events.handler';
import { ChannelService } from '../services/channel.service';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';

describe('ChannelEventsHandler', () => {
  let handler: ChannelEventsHandler;
  let channelService: {
    createDefaultChannelForUser: ReturnType<typeof vi.fn>;
    adjustVideoCount: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    channelService = {
      createDefaultChannelForUser: vi.fn().mockResolvedValue({}),
      adjustVideoCount: vi.fn().mockResolvedValue(undefined),
    };
    handler = new ChannelEventsHandler(
      channelService as unknown as ChannelService,
    );
  });

  it('provisions default channel on UserCreatedEvent', async () => {
    const event = new UserCreatedEvent(
      'user-1',
      'a@b.com',
      'Alice',
      'alice_cast',
    );

    await handler.handleUserCreated(event);

    expect(channelService.createDefaultChannelForUser).toHaveBeenCalledWith({
      userId: 'user-1',
      displayName: 'Alice',
      userName: 'alice_cast',
      email: 'a@b.com',
    });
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

    await handler.handleVideoProcessCompleted(event);

    expect(channelService.adjustVideoCount).toHaveBeenCalledWith('user-1', 1);
  });

  it('decrements video count on VideoDeletedEvent', async () => {
    const event = new VideoDeletedEvent('vid-1', 'user-1');

    await handler.handleVideoDeleted(event);

    expect(channelService.adjustVideoCount).toHaveBeenCalledWith('user-1', -1);
  });

  it('catches errors without crashing upstream emitters', async () => {
    channelService.createDefaultChannelForUser.mockRejectedValue(
      new Error('DB down'),
    );
    const event = new UserCreatedEvent('user-1', 'a@b.com', 'Alice', 'alice');

    await expect(handler.handleUserCreated(event)).resolves.toBeUndefined();
  });
});
