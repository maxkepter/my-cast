import { beforeEach, describe, expect, it, vi } from 'vitest';
import { In } from 'typeorm';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ChannelService } from './channel.service';
import { MockChannelSearchContract } from '../../contracts/mock/channel-search.contract.mock';
import { Channel } from '../../domain/entities/channel.entity';
import { ChannelFollower } from '../../domain/entities/channel-follower.entity';
import { ChannelStatus } from '../../domain/enums/channel-status.enum';
import { ChannelCreatedEvent } from '../../domain/events/channel-created.event';
import { CreatorFollowedEvent } from '../../domain/events/creator-followed.event';
import { CreatorUnfollowedEvent } from '../../domain/events/creator-unfollowed.event';

describe('ChannelService', () => {
  let service: ChannelService;
  let channelRepo: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let followerRepo: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
  };
  let txQueryBuilder: {
    update: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
  };
  let txManager: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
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
      bio: 'Hello world',
      followersCount: 10,
      totalVideos: 3,
      totalViews: 100,
    });
    return Object.assign(ch, overrides);
  };

  beforeEach(() => {
    txQueryBuilder = {
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ affected: 1 }),
    };

    channelRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn((entity) => Promise.resolve(entity)),
      createQueryBuilder: vi.fn(() => txQueryBuilder),
    };

    followerRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
    };

    txManager = {
      findOne: vi.fn(),
      save: vi.fn((_cls, entity) => Promise.resolve(entity)),
      remove: vi.fn((_cls, entity) => Promise.resolve(entity)),
      createQueryBuilder: vi.fn(() => txQueryBuilder),
    };

    dataSource = {
      transaction: vi.fn(async (cb) => cb(txManager)),
    };

    eventStreamService = {
      publish: vi.fn().mockResolvedValue(undefined),
    };

    service = new ChannelService(
      channelRepo as any,
      followerRepo as any,
      dataSource as any,
      eventStreamService as any,
    );
  });

  describe('viewChannel', () => {
    it('finds channel by UUID and checks follow status for viewer', async () => {
      const channel = makeChannel();
      channelRepo.findOne.mockResolvedValue(channel);
      followerRepo.findOne.mockResolvedValue(
        ChannelFollower.create({ channelId, followerId: viewerId }),
      );

      const res = await service.viewChannel(channelId, viewerId);

      expect(channelRepo.findOne).toHaveBeenCalledWith({
        where: { channelId },
      });
      expect(res.channelId).toBe(channelId);
      expect(res.isFollowedByViewer).toBe(true);
      expect(res.stats.followersCount).toBe(10);
      expect(res.stats.videosCount).toBe(3);
    });

    it('finds channel by @handle when identifier is not UUID', async () => {
      const channel = makeChannel();
      channelRepo.findOne.mockResolvedValue(channel);

      const res = await service.viewChannel('MyCastCreator', null);

      expect(channelRepo.findOne).toHaveBeenCalledWith({
        where: { handle: '@mycastcreator' },
      });
      expect(res.isFollowedByViewer).toBe(false);
    });

    it('hides suspended channel from public viewers but allows owner', async () => {
      const suspended = makeChannel({ status: ChannelStatus.SUSPENDED });
      channelRepo.findOne.mockResolvedValue(suspended);

      await expect(service.viewChannel(channelId, viewerId)).rejects.toThrow(
        NotFoundException,
      );

      const ownerRes = await service.viewChannel(channelId, ownerId);
      expect(ownerRes.channelId).toBe(channelId);
    });
  });

  describe('updateChannel', () => {
    it('throws ForbiddenException when non-owner attempts update', async () => {
      channelRepo.findOne.mockResolvedValue(makeChannel());

      await expect(
        service.updateChannel(channelId, viewerId, { name: 'Hacked' }),
      ).rejects.toThrow(ForbiddenException);
      expect(channelRepo.save).not.toHaveBeenCalled();
    });

    it('updates profile fields and socialLinks for owner', async () => {
      channelRepo.findOne.mockResolvedValue(makeChannel());

      const res = await service.updateChannel(channelId, ownerId, {
        name: 'Updated Name',
        bio: 'New bio',
        socialLinks: { youtube: 'https://youtube.com/@test' },
      });

      expect(channelRepo.save).toHaveBeenCalled();
      expect(res.name).toBe('Updated Name');
      expect(res.bio).toBe('New bio');
      expect(res.socialLinks?.youtube).toBe('https://youtube.com/@test');
    });
  });

  describe('followCreator & unfollowCreator', () => {
    it('forbids self-follow', async () => {
      txManager.findOne.mockResolvedValueOnce(makeChannel());

      await expect(service.followCreator(channelId, ownerId)).rejects.toThrow(
        BadRequestException,
      );
      expect(eventStreamService.publish).not.toHaveBeenCalled();
    });

    it('follows creator transactionally, increments counter atomically, and emits event', async () => {
      txManager.findOne
        .mockResolvedValueOnce(makeChannel({ followersCount: 10 }))
        .mockResolvedValueOnce(null);

      const res = await service.followCreator(channelId, viewerId);

      expect(txManager.save).toHaveBeenCalled();
      expect(txQueryBuilder.update).toHaveBeenCalledWith(Channel);
      expect(eventStreamService.publish).toHaveBeenCalledWith(
        expect.any(CreatorFollowedEvent),
      );
      expect(res.isFollowing).toBe(true);
      expect(res.followersCount).toBe(11);
    });

    it('is idempotent when already following', async () => {
      txManager.findOne
        .mockResolvedValueOnce(makeChannel({ followersCount: 10 }))
        .mockResolvedValueOnce(
          ChannelFollower.create({ channelId, followerId: viewerId }),
        );

      const res = await service.followCreator(channelId, viewerId);

      expect(txManager.save).not.toHaveBeenCalled();
      expect(eventStreamService.publish).not.toHaveBeenCalled();
      expect(res.isFollowing).toBe(true);
      expect(res.followersCount).toBe(10);
    });

    it('unfollows creator transactionally, decrements counter atomically, and emits event', async () => {
      const existing = ChannelFollower.create({
        channelId,
        followerId: viewerId,
      });
      txManager.findOne
        .mockResolvedValueOnce(makeChannel({ followersCount: 10 }))
        .mockResolvedValueOnce(existing);

      const res = await service.unfollowCreator(channelId, viewerId);

      expect(txManager.remove).toHaveBeenCalledWith(ChannelFollower, existing);
      expect(eventStreamService.publish).toHaveBeenCalledWith(
        expect.any(CreatorUnfollowedEvent),
      );
      expect(res.isFollowing).toBe(false);
      expect(res.followersCount).toBe(9);
    });
  });

  describe('getSubscriptions', () => {
    it('returns ordered active subscribed channels', async () => {
      const followedAt = new Date();
      followerRepo.find.mockResolvedValue([
        ChannelFollower.create({
          channelId,
          followerId: viewerId,
          createdAt: followedAt,
        }),
      ]);
      channelRepo.find.mockResolvedValue([makeChannel()]);

      const res = await service.getSubscriptions(viewerId);

      expect(res).toHaveLength(1);
      expect(res[0].channelId).toBe(channelId);
      expect(res[0].followedAt).toBe(followedAt);
    });

    it('returns empty array when user follows no channels', async () => {
      followerRepo.find.mockResolvedValue([]);

      const res = await service.getSubscriptions(viewerId);

      expect(res).toEqual([]);
      expect(channelRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('createDefaultChannelForUser & adjustVideoCount', () => {
    it('creates default channel idempotently and emits ChannelCreatedEvent', async () => {
      channelRepo.findOne.mockResolvedValue(null);
      channelRepo.save.mockImplementation(async (ch) => ({
        ...ch,
        channelId,
      }));

      const created = await service.createDefaultChannelForUser({
        userId: ownerId,
        displayName: 'New Creator',
        userName: 'newcreator',
      });

      expect(created.ownerId).toBe(ownerId);
      expect(created.handle).toBe('@newcreator');
      expect(eventStreamService.publish).toHaveBeenCalledWith(
        expect.any(ChannelCreatedEvent),
      );
    });

    it('adjusts video count atomically for existing owner channel', async () => {
      channelRepo.findOne.mockResolvedValue(makeChannel());

      await service.adjustVideoCount(ownerId, 1);
      await service.adjustVideoCount(ownerId, -1);

      expect(txQueryBuilder.execute).toHaveBeenCalledTimes(2);
    });
  });

  describe('ChannelQueryContract', () => {
    it('returns ChannelBasicInfo and checks ownership', async () => {
      channelRepo.findOne.mockResolvedValue(makeChannel());

      const info = await service.getChannelBasicInfo(channelId);
      const isOwner = await service.isOwnerOfChannel(channelId, ownerId);
      const isNotOwner = await service.isOwnerOfChannel(channelId, viewerId);

      expect(info).toEqual({
        channelId,
        ownerId,
        name: 'MyCast Creator',
        handle: '@mycastcreator',
        isActive: true,
      });
      expect(isOwner).toBe(true);
      expect(isNotOwner).toBe(false);
    });

    it('getSubscribedOwnerIds returns empty array when follower has no subscriptions', async () => {
      followerRepo.find.mockResolvedValue([]);

      const ownerIds = await service.getSubscribedOwnerIds(viewerId);

      expect(ownerIds).toEqual([]);
      expect(channelRepo.find).not.toHaveBeenCalled();
    });

    it('getSubscribedOwnerIds filters out suspended channels and deduplicates ownerIds', async () => {
      const channelId2 = '44444444-4444-4444-8444-444444444444';
      const channelId3 = '55555555-5555-4555-8555-555555555555';
      const suspendedOwnerId = '66666666-6666-4666-8666-666666666666';

      followerRepo.find.mockResolvedValue([
        ChannelFollower.create({ channelId, followerId: viewerId }),
        ChannelFollower.create({ channelId: channelId2, followerId: viewerId }),
        ChannelFollower.create({ channelId: channelId3, followerId: viewerId }),
      ]);
      channelRepo.find.mockResolvedValue([
        makeChannel({ channelId, ownerId, status: ChannelStatus.ACTIVE }),
        makeChannel({
          channelId: channelId2,
          ownerId,
          status: ChannelStatus.ACTIVE,
        }),
        makeChannel({
          channelId: channelId3,
          ownerId: suspendedOwnerId,
          status: ChannelStatus.SUSPENDED,
        }),
      ]);

      const result = await service.getSubscribedOwnerIds(viewerId);

      expect(channelRepo.find).toHaveBeenCalledWith({
        where: {
          channelId: In([channelId, channelId2, channelId3]),
          status: ChannelStatus.ACTIVE,
        },
      });
      expect(result).toEqual([ownerId]);
    });

    it('getChannelsByOwnerIds returns empty array for empty input without querying', async () => {
      const result = await service.getChannelsByOwnerIds([]);

      expect(result).toEqual([]);
      expect(channelRepo.find).not.toHaveBeenCalled();
    });

    it('getChannelsByOwnerIds deduplicates ownerIds, excludes suspended, and maps ChannelSummary', async () => {
      const ownerId2 = '77777777-7777-4777-8777-777777777777';
      channelRepo.find.mockResolvedValue([
        makeChannel({
          channelId,
          ownerId,
          avatarUrl: 'https://cdn.example/avatar.png',
          status: ChannelStatus.ACTIVE,
        }),
        makeChannel({
          channelId: '88888888-8888-4888-8888-888888888888',
          ownerId: ownerId2,
          status: ChannelStatus.SUSPENDED,
        }),
      ]);

      const result = await service.getChannelsByOwnerIds([
        ownerId,
        ownerId,
        ownerId2,
      ]);

      expect(channelRepo.find).toHaveBeenCalledWith({
        where: {
          ownerId: In([ownerId, ownerId2]),
          status: ChannelStatus.ACTIVE,
        },
      });
      expect(result).toEqual([
        {
          channelId,
          ownerId,
          name: 'MyCast Creator',
          handle: '@mycastcreator',
          avatarUrl: 'https://cdn.example/avatar.png',
          isActive: true,
        },
      ]);
    });

    it('getChannelByOwnerId returns ChannelSummary for active channel and null for missing/suspended', async () => {
      channelRepo.findOne.mockResolvedValueOnce(
        makeChannel({
          avatarUrl: 'https://cdn.example/avatar.png',
          status: ChannelStatus.ACTIVE,
        }),
      );

      const active = await service.getChannelByOwnerId(ownerId);

      expect(channelRepo.findOne).toHaveBeenCalledWith({
        where: { ownerId, status: ChannelStatus.ACTIVE },
      });
      expect(active).toEqual({
        channelId,
        ownerId,
        name: 'MyCast Creator',
        handle: '@mycastcreator',
        avatarUrl: 'https://cdn.example/avatar.png',
        isActive: true,
      });

      channelRepo.findOne.mockResolvedValueOnce(
        makeChannel({ status: ChannelStatus.SUSPENDED }),
      );
      expect(await service.getChannelByOwnerId(ownerId)).toBeNull();

      channelRepo.findOne.mockResolvedValueOnce(null);
      expect(await service.getChannelByOwnerId(ownerId)).toBeNull();
    });
  });

  describe('ChannelSearchContract (searchActiveChannels)', () => {
    const createSearchQueryBuilderMock = (result: Channel[]) => {
      const capturedWhereCalls: Array<{
        clause: unknown;
        params?: Record<string, unknown>;
      }> = [];

      const qb = {
        where: vi.fn((clause: unknown, params?: Record<string, unknown>) => {
          capturedWhereCalls.push({ clause, params });
          return qb;
        }),
        andWhere: vi.fn((clause: unknown, params?: Record<string, unknown>) => {
          capturedWhereCalls.push({ clause, params });
          if (
            clause &&
            typeof clause === 'object' &&
            'whereFactory' in clause &&
            typeof (clause as { whereFactory: (q: unknown) => void })
              .whereFactory === 'function'
          ) {
            (clause as { whereFactory: (q: unknown) => void }).whereFactory(qb);
          }
          return qb;
        }),
        orWhere: vi.fn((clause: unknown, params?: Record<string, unknown>) => {
          capturedWhereCalls.push({ clause, params });
          if (
            clause &&
            typeof clause === 'object' &&
            'whereFactory' in clause &&
            typeof (clause as { whereFactory: (q: unknown) => void })
              .whereFactory === 'function'
          ) {
            (clause as { whereFactory: (q: unknown) => void }).whereFactory(qb);
          }
          return qb;
        }),
        orderBy: vi.fn().mockReturnThis(),
        addOrderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue(result),
      };

      return { qb, capturedWhereCalls };
    };

    it('returns empty array without querying when query and tokens are empty or limit <= 0', async () => {
      expect(
        await service.searchActiveChannels({
          query: '   ',
          tokens: [],
          limit: 10,
        }),
      ).toEqual([]);

      expect(
        await service.searchActiveChannels({
          query: 'mycast',
          tokens: ['mycast'],
          limit: 0,
        }),
      ).toEqual([]);

      expect(channelRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('filters ACTIVE channels, escapes SQL wildcards, supports @handle, and returns candidates without viewerId', async () => {
      const activeChannel = makeChannel({
        channelId,
        ownerId,
        name: 'MyCast_100% \\ Studio',
        handle: '@mycast_studio',
        bio: 'Tech & Podcast',
        avatarUrl: 'https://cdn.example/avatar.png',
        followersCount: 500,
        totalVideos: 12,
        totalViews: 9000,
      });
      const { qb, capturedWhereCalls } = createSearchQueryBuilderMock([
        activeChannel,
      ]);
      channelRepo.createQueryBuilder.mockReturnValue(qb);

      const res = await service.searchActiveChannels({
        query: '100%_\\test',
        tokens: ['100%_\\test'],
        limit: 15,
        viewerId: null,
      });

      expect(channelRepo.createQueryBuilder).toHaveBeenCalledWith('c');
      expect(qb.where).toHaveBeenCalledWith('c.status = :activeStatus', {
        activeStatus: ChannelStatus.ACTIVE,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('c.followersCount', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('c.totalViews', 'DESC');
      expect(qb.limit).toHaveBeenCalledWith(15);
      expect(followerRepo.find).not.toHaveBeenCalled();

      const patternCall = capturedWhereCalls.find(
        (c) => c.params && 'pattern' in c.params,
      );
      expect(patternCall?.params).toEqual({
        pattern: '%100\\%\\_\\\\test%',
      });

      const handleCall = capturedWhereCalls.find(
        (c) => c.params && 'handlePattern' in c.params,
      );
      expect(handleCall?.params).toEqual({
        handlePattern: '%@100\\%\\_\\\\test%',
      });

      const tokenCall = capturedWhereCalls.find(
        (c) => c.params && 'token_0' in c.params,
      );
      expect(tokenCall?.params).toEqual({
        token_0: '%100\\%\\_\\\\test%',
        tokenHandle_0: '%@100\\%\\_\\\\test%',
      });

      expect(res).toEqual([
        {
          channelId,
          ownerId,
          name: 'MyCast_100% \\ Studio',
          handle: '@mycast_studio',
          bio: 'Tech & Podcast',
          avatarUrl: 'https://cdn.example/avatar.png',
          followersCount: 500,
          totalVideos: 12,
          totalViews: 9000,
          createdAt: activeChannel.createdAt,
          isFollowedByViewer: false,
        },
      ]);
    });

    it('batch-checks isFollowedByViewer via In(channelIds) when viewerId is provided', async () => {
      const channelId2 = '44444444-4444-4444-8444-444444444444';
      const ch1 = makeChannel({ channelId, handle: '@mycast1' });
      const ch2 = makeChannel({
        channelId: channelId2,
        ownerId: '55555555-5555-4555-8555-555555555555',
        handle: '@mycast2',
      });
      const { qb } = createSearchQueryBuilderMock([ch1, ch2]);
      channelRepo.createQueryBuilder.mockReturnValue(qb);

      followerRepo.find.mockResolvedValue([
        ChannelFollower.create({ channelId: channelId2, followerId: viewerId }),
      ]);

      const res = await service.searchActiveChannels({
        query: '@mycast',
        tokens: ['@mycast'],
        limit: 10,
        viewerId,
      });

      expect(followerRepo.find).toHaveBeenCalledWith({
        where: {
          followerId: viewerId,
          channelId: In([channelId, channelId2]),
        },
      });
      expect(res.map((c) => [c.channelId, c.isFollowedByViewer])).toEqual([
        [channelId, false],
        [channelId2, true],
      ]);
    });

    it('MockChannelSearchContract filters by name/@handle/bio and sets follow flag for authenticated viewer', async () => {
      const byHandle = await MockChannelSearchContract.searchActiveChannels({
        query: '@mycasttech',
        tokens: ['mycasttech'],
        limit: 5,
        viewerId: 'user-123',
      });
      expect(byHandle).toHaveLength(1);
      expect(byHandle[0].channelId).toBe('channel-uuid-1');
      expect(byHandle[0].isFollowedByViewer).toBe(true);

      const asGuest = await MockChannelSearchContract.searchActiveChannels({
        query: 'mycasttech',
        tokens: ['mycasttech'],
        limit: 5,
        viewerId: 'guest',
      });
      expect(asGuest).toHaveLength(1);
      expect(asGuest[0].isFollowedByViewer).toBe(false);

      const byBio = await MockChannelSearchContract.searchActiveChannels({
        query: 'adaptive bitrate',
        tokens: ['adaptive', 'bitrate'],
        limit: 5,
      });
      expect(byBio.map((c) => c.channelId)).toEqual(['channel-uuid-3']);
    });
  });

  describe('getMyChannel', () => {
    it('auto-provisions default channel when user has no channel row yet', async () => {
      const createdChannel = makeChannel({
        ownerId: 'legacy-user-1',
        name: 'Creator',
        handle: '@creator',
      });
      channelRepo.findOne.mockResolvedValue(null);
      channelRepo.save.mockResolvedValueOnce(createdChannel);

      const res = await service.getMyChannel('legacy-user-1');

      expect(channelRepo.save).toHaveBeenCalledTimes(1);
      expect(res.ownerId).toBe('legacy-user-1');
    });
  });
});
