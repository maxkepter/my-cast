import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelController } from './channel.controller';
import { ChannelService } from '../../application/services/channel.service';
import {
  ChannelDetailResDto,
  ChannelStatsResDto,
  FollowStatusResDto,
  SubscribedChannelResDto,
} from '../../dtos/res.dto';

describe('ChannelController', () => {
  let controller: ChannelController;
  let channelService: {
    getMyChannel: ReturnType<typeof vi.fn>;
    getSubscriptions: ReturnType<typeof vi.fn>;
    viewChannel: ReturnType<typeof vi.fn>;
    updateChannel: ReturnType<typeof vi.fn>;
    followCreator: ReturnType<typeof vi.fn>;
    unfollowCreator: ReturnType<typeof vi.fn>;
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const channelId = '22222222-2222-4222-8222-222222222222';

  const mockDetail = ChannelDetailResDto.of({
    channelId,
    ownerId: userId,
    name: 'Test Channel',
    handle: '@testchannel',
    bio: 'Bio',
    avatarUrl: '',
    bannerUrl: '',
    stats: ChannelStatsResDto.of(5, 2, 100),
    isFollowedByViewer: false,
  });

  beforeEach(() => {
    channelService = {
      getMyChannel: vi.fn(),
      getSubscriptions: vi.fn(),
      viewChannel: vi.fn(),
      updateChannel: vi.fn(),
      followCreator: vi.fn(),
      unfollowCreator: vi.fn(),
    };
    controller = new ChannelController(
      channelService as unknown as ChannelService,
    );
  });

  it('getMyChannel delegates to channelService.getMyChannel', async () => {
    channelService.getMyChannel.mockResolvedValue(mockDetail);

    const res = await controller.getMyChannel(userId);

    expect(channelService.getMyChannel).toHaveBeenCalledWith(userId);
    expect(res).toBe(mockDetail);
  });

  it('getSubscriptions delegates to channelService.getSubscriptions', async () => {
    const subs = [
      SubscribedChannelResDto.of({
        channelId,
        ownerId: userId,
        name: 'Test Channel',
        handle: '@testchannel',
        avatarUrl: '',
        followersCount: 5,
        totalVideos: 2,
        followedAt: new Date(),
      }),
    ];
    channelService.getSubscriptions.mockResolvedValue(subs);

    const res = await controller.getSubscriptions(userId);

    expect(channelService.getSubscriptions).toHaveBeenCalledWith(userId);
    expect(res).toEqual(subs);
  });

  it('viewChannel delegates identifier and optional viewerId', async () => {
    channelService.viewChannel.mockResolvedValue(mockDetail);

    const res = await controller.viewChannel('@testchannel', undefined);

    expect(channelService.viewChannel).toHaveBeenCalledWith(
      '@testchannel',
      null,
    );
    expect(res).toBe(mockDetail);
  });

  it('updateChannel delegates channelId, userId, and dto', async () => {
    channelService.updateChannel.mockResolvedValue(mockDetail);

    const res = await controller.updateChannel(channelId, userId, {
      name: 'Updated',
    });

    expect(channelService.updateChannel).toHaveBeenCalledWith(
      channelId,
      userId,
      { name: 'Updated' },
    );
    expect(res).toBe(mockDetail);
  });

  it('followChannel and unfollowChannel delegate to service', async () => {
    const followRes = FollowStatusResDto.of(channelId, true, 6);
    const unfollowRes = FollowStatusResDto.of(channelId, false, 5);
    channelService.followCreator.mockResolvedValue(followRes);
    channelService.unfollowCreator.mockResolvedValue(unfollowRes);

    expect(await controller.followChannel(channelId, userId)).toBe(followRes);
    expect(await controller.unfollowChannel(channelId, userId)).toBe(
      unfollowRes,
    );
    expect(await controller.unfollowChannelPost(channelId, userId)).toBe(
      unfollowRes,
    );
  });
});
