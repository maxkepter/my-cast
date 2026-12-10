import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, Repository } from 'typeorm';
import {
  USER_QUERY_CONTRACT,
  UserQueryContract,
} from '../../../user/contracts/user-query.contract';
import {
  ChannelBasicInfo,
  ChannelQueryContract,
  ChannelSummary,
  ChannelWatchSummary,
} from '../../contracts/channel-query.contract';
import {
  ChannelSearchContract,
  ChannelSearchParams,
  SearchChannelCandidate,
} from '../../contracts/channel-search.contract';
import { Channel } from '../../domain/entities/channel.entity';
import { ChannelFollower } from '../../domain/entities/channel-follower.entity';
import { ChannelStatus } from '../../domain/enums/channel-status.enum';
import { ChannelAvatarUpdatedEvent } from '../../domain/events/channel-avatar-updated.event';
import { ChannelCreatedEvent } from '../../domain/events/channel-created.event';
import { CreatorFollowedEvent } from '../../domain/events/creator-followed.event';
import { CreatorUnfollowedEvent } from '../../domain/events/creator-unfollowed.event';
import { ChannelHandle } from '../../domain/value-objects/channel-handle.vo';
import { SocialLinks } from '../../domain/value-objects/social-links.vo';
import { UpdateChannelReqDto } from '../../dtos/req.dto';
import {
  ChannelDetailResDto,
  ChannelStatsResDto,
  FollowStatusResDto,
  SubscribedChannelResDto,
} from '../../dtos/res.dto';
import { FollowCreatorUseCase } from '../usecases/follow-creator.usecase';
import { ManageChannelUseCase } from '../usecases/manage-channel.usecase';
import { UnfollowCreatorUseCase } from '../usecases/unfollow-creator.usecase';
import { ViewChannelUseCase } from '../usecases/view-channel.usecase';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ChannelService
  implements
    ManageChannelUseCase,
    ViewChannelUseCase,
    FollowCreatorUseCase,
    UnfollowCreatorUseCase,
    ChannelQueryContract,
    ChannelSearchContract
{
  constructor(
    @InjectRepository(Channel)
    private readonly channelRepo: Repository<Channel>,
    @InjectRepository(ChannelFollower)
    private readonly followerRepo: Repository<ChannelFollower>,
    private readonly dataSource: DataSource,
    private readonly eventEmitter: EventEmitter2,
    @Optional()
    @Inject(USER_QUERY_CONTRACT)
    private readonly userQuery?: UserQueryContract,
  ) {}

  execute(
    channelId: string,
    ownerId: string,
    dto: UpdateChannelReqDto,
  ): Promise<ChannelDetailResDto>;
  execute(
    identifier: string,
    viewerId?: string | null,
  ): Promise<ChannelDetailResDto>;
  execute(channelId: string, followerId: string): Promise<FollowStatusResDto>;
  async execute(
    arg1: string,
    arg2?: string | null,
    arg3?: UpdateChannelReqDto,
  ): Promise<ChannelDetailResDto | FollowStatusResDto> {
    if (arg3 !== undefined) {
      return this.updateChannel(arg1, arg2 ?? '', arg3);
    }
    return this.viewChannel(arg1, arg2);
  }

  async getMyChannel(ownerId: string): Promise<ChannelDetailResDto> {
    const channel = await this.channelRepo.findOne({ where: { ownerId } });
    if (!channel) {
      const provisioned = await this.createDefaultChannelForUser({
        userId: ownerId,
      });
      return this.toDetailDto(provisioned, false);
    }
    return this.toDetailDto(channel, false);
  }

  async viewChannel(
    identifier: string,
    viewerId?: string | null,
  ): Promise<ChannelDetailResDto> {
    const trimmed = identifier.trim();
    const isUuid = UUID_REGEX.test(trimmed);

    let channel: Channel | null = null;
    if (isUuid) {
      channel = await this.channelRepo.findOne({
        where: { channelId: trimmed },
      });
      if (!channel) {
        channel = await this.channelRepo.findOne({
          where: { ownerId: trimmed },
        });
      }
    } else {
      channel = await this.channelRepo.findOne({
        where: { handle: ChannelHandle.format(trimmed) },
      });
    }

    if (!channel) {
      throw new NotFoundException('Channel not found');
    }

    if (
      channel.status === ChannelStatus.SUSPENDED &&
      viewerId !== channel.ownerId
    ) {
      throw new NotFoundException('Channel not found');
    }

    let isFollowedByViewer = false;
    if (viewerId) {
      const follow = await this.followerRepo.findOne({
        where: { channelId: channel.channelId, followerId: viewerId },
      });
      isFollowedByViewer = Boolean(follow);
    }

    return this.toDetailDto(channel, isFollowedByViewer);
  }

  async updateChannel(
    channelId: string,
    ownerId: string,
    dto: UpdateChannelReqDto,
  ): Promise<ChannelDetailResDto> {
    const channel = await this.channelRepo.findOne({ where: { channelId } });
    if (!channel) {
      throw new NotFoundException('Channel not found');
    }
    if (channel.ownerId !== ownerId) {
      throw new ForbiddenException(
        'You do not have permission to update this channel',
      );
    }

    const socialLinks = dto.socialLinks
      ? this.mapSocialLinksInput(dto.socialLinks)
      : undefined;

    channel.updateProfile({
      name: dto.name !== undefined ? dto.name.trim() : undefined,
      bio: dto.bio,
      avatarUrl: dto.avatarUrl,
      bannerUrl: dto.bannerUrl,
      socialLinks,
    });

    const saved = await this.channelRepo.save(channel);
    if (dto.avatarUrl !== undefined) {
      this.eventEmitter.emit(
        ChannelAvatarUpdatedEvent.EVENT_NAME,
        new ChannelAvatarUpdatedEvent(
          saved.ownerId,
          saved.channelId,
          saved.avatarUrl ?? '',
        ),
      );
    }
    return this.toDetailDto(saved, false);
  }

  async followCreator(
    channelId: string,
    followerId: string,
  ): Promise<FollowStatusResDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      const channel = await manager.findOne(Channel, {
        where: { channelId },
      });
      if (!channel) {
        throw new NotFoundException('Channel not found');
      }
      if (channel.status === ChannelStatus.SUSPENDED) {
        throw new BadRequestException('Cannot follow a suspended channel');
      }
      if (channel.ownerId === followerId) {
        throw new BadRequestException('You cannot follow your own channel');
      }

      const existing = await manager.findOne(ChannelFollower, {
        where: { channelId, followerId },
      });
      if (existing) {
        return {
          alreadyFollowing: true,
          followersCount: channel.followersCount ?? 0,
        };
      }

      const follow = ChannelFollower.create({ channelId, followerId });
      await manager.save(ChannelFollower, follow);

      await manager
        .createQueryBuilder()
        .update(Channel)
        .set({ followersCount: () => '"followersCount" + 1' })
        .where('channelId = :channelId', { channelId })
        .execute();

      return {
        alreadyFollowing: false,
        followersCount: (channel.followersCount ?? 0) + 1,
      };
    });

    if (!result.alreadyFollowing) {
      this.eventEmitter.emit(
        CreatorFollowedEvent.EVENT_NAME,
        new CreatorFollowedEvent(channelId, followerId),
      );
    }

    return FollowStatusResDto.of(channelId, true, result.followersCount);
  }

  async unfollowCreator(
    channelId: string,
    followerId: string,
  ): Promise<FollowStatusResDto> {
    const result = await this.dataSource.transaction(async (manager) => {
      const channel = await manager.findOne(Channel, {
        where: { channelId },
      });
      if (!channel) {
        throw new NotFoundException('Channel not found');
      }

      const existing = await manager.findOne(ChannelFollower, {
        where: { channelId, followerId },
      });
      if (!existing) {
        return {
          wasFollowing: false,
          followersCount: channel.followersCount ?? 0,
        };
      }

      await manager.remove(ChannelFollower, existing);

      await manager
        .createQueryBuilder()
        .update(Channel)
        .set({ followersCount: () => 'GREATEST("followersCount" - 1, 0)' })
        .where('channelId = :channelId', { channelId })
        .execute();

      return {
        wasFollowing: true,
        followersCount: Math.max(0, (channel.followersCount ?? 0) - 1),
      };
    });

    if (result.wasFollowing) {
      this.eventEmitter.emit(
        CreatorUnfollowedEvent.EVENT_NAME,
        new CreatorUnfollowedEvent(channelId, followerId),
      );
    }

    return FollowStatusResDto.of(channelId, false, result.followersCount);
  }

  async getSubscriptions(
    followerId: string,
  ): Promise<SubscribedChannelResDto[]> {
    const follows = await this.followerRepo.find({
      where: { followerId },
      order: { createdAt: 'DESC' },
    });

    if (follows.length === 0) {
      return [];
    }

    const channelIds = follows.map((f) => f.channelId);
    const channels = await this.channelRepo.find({
      where: {
        channelId: In(channelIds),
        status: ChannelStatus.ACTIVE,
      },
    });

    const channelMap = new Map(channels.map((c) => [c.channelId, c]));
    const subscriptions: SubscribedChannelResDto[] = [];

    for (const follow of follows) {
      const ch = channelMap.get(follow.channelId);
      if (!ch) continue;
      subscriptions.push(
        SubscribedChannelResDto.of({
          channelId: ch.channelId,
          ownerId: ch.ownerId,
          name: ch.name,
          handle: ch.handle,
          avatarUrl: ch.avatarUrl,
          followersCount: ch.followersCount ?? 0,
          totalVideos: ch.totalVideos ?? 0,
          followedAt: follow.createdAt,
        }),
      );
    }

    return subscriptions;
  }

  async createDefaultChannelForUser(params: {
    userId: string;
    displayName?: string;
    userName?: string;
    email?: string;
    avatarUrl?: string;
  }): Promise<Channel> {
    const existing = await this.channelRepo.findOne({
      where: { ownerId: params.userId },
    });
    if (existing) {
      return existing;
    }

    const rawName = (params.displayName || params.userName || 'Creator').trim();
    const name = (rawName.length < 3 ? `${rawName} Channel` : rawName).slice(
      0,
      50,
    );

    const handle = await this.generateUniqueHandle(
      params.userName || params.displayName || params.userId,
      params.userId,
    );

    let avatarUrl = params.avatarUrl;
    if (avatarUrl === undefined && this.userQuery) {
      const userSummary = await this.userQuery.getUserSummary(params.userId);
      avatarUrl = userSummary?.avatar;
    }

    const channel = Channel.create({
      ownerId: params.userId,
      name,
      handle,
      avatarUrl,
    });

    const saved = await this.channelRepo.save(channel);

    this.eventEmitter.emit(
      ChannelCreatedEvent.EVENT_NAME,
      new ChannelCreatedEvent(saved.channelId, saved.ownerId, saved.name),
    );

    return saved;
  }

  async adjustVideoCount(ownerId: string, delta: number): Promise<void> {
    if (!ownerId || delta === 0) return;

    const channel = await this.channelRepo.findOne({ where: { ownerId } });
    if (!channel) return;

    if (delta > 0) {
      await this.channelRepo
        .createQueryBuilder()
        .update(Channel)
        .set({ totalVideos: () => `"totalVideos" + ${Math.trunc(delta)}` })
        .where('channelId = :channelId', { channelId: channel.channelId })
        .execute();
    } else {
      const dec = Math.abs(Math.trunc(delta));
      await this.channelRepo
        .createQueryBuilder()
        .update(Channel)
        .set({
          totalVideos: () => `GREATEST("totalVideos" - ${dec}, 0)`,
        })
        .where('channelId = :channelId', { channelId: channel.channelId })
        .execute();
    }
  }

  async getChannelBasicInfo(
    channelId: string,
  ): Promise<ChannelBasicInfo | null> {
    const channel = await this.channelRepo.findOne({ where: { channelId } });
    if (!channel) {
      return null;
    }
    return {
      channelId: channel.channelId,
      ownerId: channel.ownerId,
      name: channel.name,
      handle: channel.handle,
      isActive: channel.status === ChannelStatus.ACTIVE,
    };
  }

  async isOwnerOfChannel(channelId: string, userId: string): Promise<boolean> {
    const channel = await this.channelRepo.findOne({ where: { channelId } });
    return Boolean(channel && channel.ownerId === userId);
  }

  async getSubscribedOwnerIds(followerId: string): Promise<string[]> {
    if (!followerId) {
      return [];
    }

    const follows = await this.followerRepo.find({
      where: { followerId },
    });

    if (follows.length === 0) {
      return [];
    }

    const channelIds = Array.from(new Set(follows.map((f) => f.channelId)));
    const channels = await this.channelRepo.find({
      where: {
        channelId: In(channelIds),
        status: ChannelStatus.ACTIVE,
      },
    });

    return Array.from(
      new Set(
        channels
          .filter((c) => c.status === ChannelStatus.ACTIVE)
          .map((c) => c.ownerId),
      ),
    );
  }

  async getChannelsByOwnerIds(ownerIds: string[]): Promise<ChannelSummary[]> {
    const uniqueOwnerIds = Array.from(new Set(ownerIds.filter(Boolean)));
    if (uniqueOwnerIds.length === 0) {
      return [];
    }

    const channels = await this.channelRepo.find({
      where: {
        ownerId: In(uniqueOwnerIds),
        status: ChannelStatus.ACTIVE,
      },
    });

    return channels
      .filter((c) => c.status === ChannelStatus.ACTIVE)
      .map((c) => this.toChannelSummary(c));
  }

  async getChannelByOwnerId(ownerId: string): Promise<ChannelSummary | null> {
    if (!ownerId) {
      return null;
    }

    const channel = await this.channelRepo.findOne({
      where: {
        ownerId,
        status: ChannelStatus.ACTIVE,
      },
    });

    if (!channel || channel.status !== ChannelStatus.ACTIVE) {
      return null;
    }

    return this.toChannelSummary(channel);
  }

  async syncAvatarFromUser(ownerId: string, avatarUrl: string): Promise<void> {
    if (!ownerId) {
      return;
    }
    await this.channelRepo.update({ ownerId }, { avatarUrl });
  }

  async getChannelDetailByOwnerId(
    ownerId: string,
    viewerId?: string | null,
  ): Promise<ChannelWatchSummary | null> {
    if (!ownerId) {
      return null;
    }

    const channel = await this.channelRepo.findOne({
      where: {
        ownerId,
        status: ChannelStatus.ACTIVE,
      },
    });

    if (!channel || channel.status !== ChannelStatus.ACTIVE) {
      return null;
    }

    let isFollowedByViewer = false;
    if (viewerId) {
      const follow = await this.followerRepo.findOne({
        where: { channelId: channel.channelId, followerId: viewerId },
      });
      isFollowedByViewer = Boolean(follow);
    }

    return {
      ...this.toChannelSummary(channel),
      followersCount: channel.followersCount ?? 0,
      isFollowedByViewer,
    };
  }

  async searchActiveChannels(
    params: ChannelSearchParams,
  ): Promise<SearchChannelCandidate[]> {
    const trimmed = params.query?.trim() ?? '';
    const tokens = Array.from(
      new Set((params.tokens ?? []).map((t) => t.trim()).filter(Boolean)),
    );
    const limit = Math.trunc(params.limit ?? 0);

    if (limit <= 0 || (!trimmed && tokens.length === 0)) {
      return [];
    }

    const cleanQuery = trimmed.replace(/^@+/, '');
    const pattern = `%${this.escapeLikePattern(trimmed)}%`;
    const handleTarget = cleanQuery.length > 0 ? `@${cleanQuery}` : trimmed;
    const handlePattern = `%${this.escapeLikePattern(handleTarget)}%`;

    const qb = this.channelRepo
      .createQueryBuilder('c')
      .where('c.status = :activeStatus', {
        activeStatus: ChannelStatus.ACTIVE,
      })
      .andWhere(
        new Brackets((searchQb) => {
          if (trimmed.length > 0) {
            searchQb
              .where("c.name ILIKE :pattern ESCAPE '\\'", { pattern })
              .orWhere("c.handle ILIKE :handlePattern ESCAPE '\\'", {
                handlePattern,
              })
              .orWhere("c.handle ILIKE :pattern ESCAPE '\\'", { pattern })
              .orWhere("c.bio ILIKE :pattern ESCAPE '\\'", { pattern });
          }

          if (tokens.length > 0) {
            const tokenBracket = new Brackets((tokenQb) => {
              tokens.forEach((token, idx) => {
                const tokenParam = `token_${idx}`;
                const handleParam = `tokenHandle_${idx}`;
                const tokenClean = token.replace(/^@+/, '');
                const tokenPattern = `%${this.escapeLikePattern(token)}%`;
                const tokenHandlePattern = `%${this.escapeLikePattern(
                  tokenClean.length > 0 ? `@${tokenClean}` : token,
                )}%`;
                const clause = `(c.name ILIKE :${tokenParam} ESCAPE '\\' OR c.handle ILIKE :${handleParam} ESCAPE '\\' OR c.handle ILIKE :${tokenParam} ESCAPE '\\')`;

                if (idx === 0) {
                  tokenQb.where(clause, {
                    [tokenParam]: tokenPattern,
                    [handleParam]: tokenHandlePattern,
                  });
                } else {
                  tokenQb.andWhere(clause, {
                    [tokenParam]: tokenPattern,
                    [handleParam]: tokenHandlePattern,
                  });
                }
              });
            });

            if (trimmed.length > 0) {
              searchQb.orWhere(tokenBracket);
            } else {
              searchQb.where(tokenBracket);
            }
          }
        }),
      )
      .orderBy('c.followersCount', 'DESC')
      .addOrderBy('c.totalViews', 'DESC')
      .limit(limit);

    const channels = await qb.getMany();
    if (channels.length === 0) {
      return [];
    }

    let followedChannelIds = new Set<string>();
    if (params.viewerId) {
      const channelIds = channels.map((c) => c.channelId);
      const follows = await this.followerRepo.find({
        where: {
          followerId: params.viewerId,
          channelId: In(channelIds),
        },
      });
      followedChannelIds = new Set(follows.map((f) => f.channelId));
    }

    return channels.map((channel) => ({
      channelId: channel.channelId,
      ownerId: channel.ownerId,
      name: channel.name,
      handle: channel.handle,
      bio: channel.bio ?? '',
      avatarUrl: channel.avatarUrl ?? '',
      followersCount: channel.followersCount ?? 0,
      totalVideos: channel.totalVideos ?? 0,
      totalViews: channel.totalViews ?? 0,
      createdAt: channel.createdAt,
      isFollowedByViewer: params.viewerId
        ? followedChannelIds.has(channel.channelId)
        : false,
    }));
  }

  private escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  }

  private toChannelSummary(channel: Channel): ChannelSummary {
    return {
      channelId: channel.channelId,
      ownerId: channel.ownerId,
      name: channel.name,
      handle: channel.handle,
      avatarUrl: channel.avatarUrl ?? '',
      isActive: channel.status === ChannelStatus.ACTIVE,
    };
  }

  private async generateUniqueHandle(
    seed: string,
    userId: string,
  ): Promise<string> {
    const sanitized = seed
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 22);

    const base =
      sanitized.length >= 3 ? sanitized : `user_${userId.slice(0, 6)}`;
    const candidate = ChannelHandle.format(base);

    const taken = await this.channelRepo.findOne({
      where: { handle: candidate },
    });
    if (!taken && ChannelHandle.isValid(candidate)) {
      return candidate;
    }

    const suffix = userId.replace(/[^a-z0-9]/gi, '').slice(0, 6) || '1';
    const fallback = ChannelHandle.format(`${base.slice(0, 23)}_${suffix}`);
    return ChannelHandle.create(fallback).getValue();
  }

  private mapSocialLinksInput(links: Record<string, string>): SocialLinks {
    const { youtube, twitter, facebook, website, ...rest } = links;
    const others = Object.keys(rest).length > 0 ? rest : undefined;
    return SocialLinks.create({
      youtube,
      twitter,
      facebook,
      website,
      others,
    });
  }

  private toDetailDto(
    channel: Channel,
    isFollowedByViewer: boolean,
  ): ChannelDetailResDto {
    const stats = ChannelStatsResDto.of(
      channel.followersCount ?? channel.stats?.followersCount ?? 0,
      channel.totalVideos ?? channel.stats?.totalVideos ?? 0,
      channel.totalViews ?? channel.stats?.totalViews ?? 0,
    );

    const socialLinks = this.flattenSocialLinks(channel.socialLinks);

    return ChannelDetailResDto.of({
      channelId: channel.channelId,
      ownerId: channel.ownerId,
      name: channel.name,
      handle: channel.handle,
      bio: channel.bio ?? '',
      avatarUrl: channel.avatarUrl ?? '',
      bannerUrl: channel.bannerUrl ?? '',
      stats,
      socialLinks,
      isFollowedByViewer,
    });
  }

  private flattenSocialLinks(
    links?: SocialLinks,
  ): Record<string, string> | undefined {
    if (!links) return undefined;
    const record: Record<string, string> = {};
    if (links.youtube) record.youtube = links.youtube;
    if (links.twitter) record.twitter = links.twitter;
    if (links.facebook) record.facebook = links.facebook;
    if (links.website) record.website = links.website;
    if (links.others) {
      for (const [key, val] of Object.entries(links.others)) {
        if (val) record[key] = val;
      }
    }
    return Object.keys(record).length > 0 ? record : undefined;
  }
}
