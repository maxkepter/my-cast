import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockUserQueryContract } from '../user/contracts/mock/user-query.contract.mock';
import { UserUpdatedEvent } from '../user/domain/events/user-updated.event';
import { SyncChannelAvatarHandler } from './application/handlers/sync-channel-avatar.handler';
import { ChannelService } from './application/services/channel.service';
import { Channel } from './domain/entities/channel.entity';
import { ChannelFollower } from './domain/entities/channel-follower.entity';
import { ChannelStatus } from './domain/enums/channel-status.enum';
import { ChannelAvatarUpdatedEvent } from './domain/events/channel-avatar-updated.event';

describe('ChannelService (Owner Lookup & Avatar Sync)', () => {
  let service: ChannelService;
  let handler: SyncChannelAvatarHandler;
  let channelRepo: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let followerRepo: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let eventStreamService: {
    publish: ReturnType<typeof vi.fn>;
  };

  const channelId = '11111111-1111-4111-8111-111111111111';
  const ownerId = '22222222-2222-4222-8222-222222222222';
  const viewerId = '33333333-3333-4333-8333-333333333333';

  const makeChannel = (overrides: Partial<Channel> = {}): Channel => {
    const ch = Channel.create({
      channelId,
      ownerId,
      name: 'MyCast Creator',
      handle: '@mycastcreator',
      followersCount: 15,
      totalVideos: 4,
      totalViews: 200,
    });
    return Object.assign(ch, overrides);
  };

  beforeEach(() => {
    channelRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn((entity) => Promise.resolve(entity)),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: vi.fn(),
    };

    followerRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
    };

    dataSource = {
      transaction: vi.fn(),
    };

    eventStreamService = {
      publish: vi.fn().mockResolvedValue(undefined),
    };

    service = new ChannelService(
      channelRepo as any,
      followerRepo as any,
      dataSource as any,
      eventStreamService as any,
      MockUserQueryContract,
    );

    handler = new SyncChannelAvatarHandler(service);
  });

  describe('viewChannel ownerId fallback', () => {
    it('falls back to ownerId lookup when UUID is not found by channelId', async () => {
      const channel = makeChannel();
      channelRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(channel);
      followerRepo.findOne.mockResolvedValue(null);

      const res = await service.viewChannel(ownerId, viewerId);

      expect(channelRepo.findOne).toHaveBeenNthCalledWith(1, {
        where: { channelId: ownerId },
      });
      expect(channelRepo.findOne).toHaveBeenNthCalledWith(2, {
        where: { ownerId },
      });
      expect(res.channelId).toBe(channelId);
      expect(res.ownerId).toBe(ownerId);
    });
  });

  describe('getChannelDetailByOwnerId', () => {
    it('returns ChannelWatchSummary with followersCount and isFollowedByViewer', async () => {
      const channel = makeChannel({
        avatarUrl: 'https://cdn.example.com/ch.png',
      });
      channelRepo.findOne.mockResolvedValue(channel);
      followerRepo.findOne.mockResolvedValue(
        ChannelFollower.create({ channelId, followerId: viewerId }),
      );

      const res = await service.getChannelDetailByOwnerId(ownerId, viewerId);

      expect(channelRepo.findOne).toHaveBeenCalledWith({
        where: { ownerId, status: ChannelStatus.ACTIVE },
      });
      expect(res).toEqual({
        channelId,
        ownerId,
        name: 'MyCast Creator',
        handle: '@mycastcreator',
        avatarUrl: 'https://cdn.example.com/ch.png',
        isActive: true,
        followersCount: 15,
        isFollowedByViewer: true,
      });
    });

    it('returns null when channel is not found or ownerId is empty', async () => {
      expect(await service.getChannelDetailByOwnerId('')).toBeNull();
      channelRepo.findOne.mockResolvedValue(null);
      expect(await service.getChannelDetailByOwnerId(ownerId)).toBeNull();
    });
  });

  describe('avatar initialization & bidirectional sync', () => {
    it('initializes avatarUrl from MockUserQueryContract when creating default channel', async () => {
      channelRepo.findOne.mockResolvedValue(null);

      const created = await service.createDefaultChannelForUser({
        userId: ownerId,
        displayName: 'Sample User',
        userName: 'sample_user',
      });

      expect(created.avatarUrl).toBe('https://cdn.example.com/avatar.png');
    });

    it('emits ChannelAvatarUpdatedEvent when updateChannel updates avatarUrl', async () => {
      const channel = makeChannel();
      channelRepo.findOne.mockResolvedValue(channel);

      await service.updateChannel(channelId, ownerId, {
        avatarUrl: 'https://cdn.example.com/new-avatar.png',
      });

      expect(eventStreamService.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId,
          channelId,
          avatarUrl: 'https://cdn.example.com/new-avatar.png',
        }),
      );
    });

    it('syncs channel.avatarUrl on UserUpdatedEvent without re-emitting ChannelAvatarUpdatedEvent', async () => {
      const event = new UserUpdatedEvent(
        ownerId,
        'Updated User',
        'https://cdn.example.com/synced.png',
      );

      await handler.handle(event);

      expect(channelRepo.update).toHaveBeenCalledWith(
        { ownerId },
        { avatarUrl: 'https://cdn.example.com/synced.png' },
      );
      expect(eventStreamService.publish).not.toHaveBeenCalled();
    });
  });
});
