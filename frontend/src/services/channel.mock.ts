import {
  ChannelDetailRes,
  ChannelServiceContract,
  FollowStatusRes,
  SubscribedChannelRes,
  UpdateChannelReq,
} from "@/types/channel";

export const mockChannels: ChannelDetailRes[] = [
  {
    channelId: "ch-1001",
    ownerId: "u-current",
    name: "MyCast Studio",
    handle: "@mycaststudio",
    bio: "Official creator studio channel for tutorials, live streams, and podcasts.",
    avatarUrl: "",
    bannerUrl: "",
    stats: {
      followersCount: 1240,
      videosCount: 18,
      totalViews: 45200,
    },
    socialLinks: {
      website: "https://mycast.local",
    },
    isFollowedByViewer: false,
  },
  {
    channelId: "ch-1002",
    ownerId: "u-creator-1",
    name: "Tech Architecture Lab",
    handle: "@techarchlab",
    bio: "Deep dives into Clean Architecture, NestJS, FFmpeg pipelines, and distributed systems.",
    avatarUrl: "",
    bannerUrl: "",
    stats: {
      followersCount: 8420,
      videosCount: 42,
      totalViews: 310500,
    },
    socialLinks: {
      youtube: "https://youtube.com/@techarchlab",
      twitter: "https://twitter.com/techarchlab",
    },
    isFollowedByViewer: true,
  },
  {
    channelId: "ch-1003",
    ownerId: "u-creator-2",
    name: "Design & Motion",
    handle: "@designmotion",
    bio: "UI/UX craft, Tailwind CSS patterns, and product design systems.",
    avatarUrl: "",
    bannerUrl: "",
    stats: {
      followersCount: 3150,
      videosCount: 15,
      totalViews: 89400,
    },
    socialLinks: {
      website: "https://designmotion.dev",
    },
    isFollowedByViewer: false,
  },
];

export class MockChannelHttpError extends Error {
  response: {
    status: number;
    data: {
      message: string;
    };
  };

  constructor(status: number, message: string) {
    super(message);
    this.name = "MockChannelHttpError";
    this.response = {
      status,
      data: { message },
    };
  }
}

export class MockChannelService implements ChannelServiceContract {
  private channels: ChannelDetailRes[];
  private followedAtMap = new Map<string, string>();
  private currentUserId = "u-current";

  constructor(initialChannels: ChannelDetailRes[] = mockChannels) {
    this.channels = initialChannels.map((channel) => ({
      ...channel,
      stats: { ...channel.stats },
      socialLinks: channel.socialLinks ? { ...channel.socialLinks } : undefined,
    }));

    for (const channel of this.channels) {
      if (channel.isFollowedByViewer) {
        this.followedAtMap.set(channel.channelId, "2026-12-01T10:00:00.000Z");
      }
    }
  }

  private cloneChannel(channel: ChannelDetailRes): ChannelDetailRes {
    return {
      ...channel,
      stats: { ...channel.stats },
      socialLinks: channel.socialLinks ? { ...channel.socialLinks } : undefined,
    };
  }

  private findChannelOrThrow(identifier: string): ChannelDetailRes {
    const normalized = identifier.trim().toLowerCase();
    const channel = this.channels.find(
      (c) =>
        c.channelId.toLowerCase() === normalized ||
        c.handle.toLowerCase() === normalized,
    );

    if (!channel) {
      throw new MockChannelHttpError(404, "Channel not found");
    }

    return channel;
  }

  async getMyChannel(): Promise<ChannelDetailRes> {
    const own = this.channels.find((c) => c.ownerId === this.currentUserId);
    if (!own) {
      throw new MockChannelHttpError(404, "Channel not found");
    }
    return this.cloneChannel(own);
  }

  async getSubscriptions(): Promise<SubscribedChannelRes[]> {
    return this.channels
      .filter((c) => c.isFollowedByViewer)
      .map((c) => ({
        channelId: c.channelId,
        ownerId: c.ownerId,
        name: c.name,
        handle: c.handle,
        avatarUrl: c.avatarUrl,
        followersCount: c.stats.followersCount,
        totalVideos: c.stats.videosCount,
        followedAt:
          this.followedAtMap.get(c.channelId) ?? new Date().toISOString(),
      }));
  }

  async getChannel(identifier: string): Promise<ChannelDetailRes> {
    const channel = this.findChannelOrThrow(identifier);
    return this.cloneChannel(channel);
  }

  async updateChannel(
    channelId: string,
    req: UpdateChannelReq,
  ): Promise<ChannelDetailRes> {
    const channel = this.findChannelOrThrow(channelId);
    if (channel.ownerId !== this.currentUserId) {
      throw new MockChannelHttpError(
        403,
        "You do not have permission to update this channel",
      );
    }

    if (req.name !== undefined) {
      channel.name = req.name.trim();
    }
    if (req.bio !== undefined) {
      channel.bio = req.bio;
    }
    if (req.avatarUrl !== undefined) {
      channel.avatarUrl = req.avatarUrl;
    }
    if (req.bannerUrl !== undefined) {
      channel.bannerUrl = req.bannerUrl;
    }
    if (req.socialLinks !== undefined) {
      channel.socialLinks = { ...req.socialLinks };
    }

    return this.cloneChannel(channel);
  }

  async followChannel(channelId: string): Promise<FollowStatusRes> {
    const channel = this.findChannelOrThrow(channelId);
    if (channel.ownerId === this.currentUserId) {
      throw new MockChannelHttpError(400, "You cannot follow your own channel");
    }

    if (!channel.isFollowedByViewer) {
      channel.isFollowedByViewer = true;
      channel.stats.followersCount += 1;
      this.followedAtMap.set(channel.channelId, new Date().toISOString());
    }

    return {
      channelId: channel.channelId,
      isFollowing: true,
      followersCount: channel.stats.followersCount,
    };
  }

  async unfollowChannel(channelId: string): Promise<FollowStatusRes> {
    const channel = this.findChannelOrThrow(channelId);

    if (channel.isFollowedByViewer) {
      channel.isFollowedByViewer = false;
      channel.stats.followersCount = Math.max(
        0,
        channel.stats.followersCount - 1,
      );
      this.followedAtMap.delete(channel.channelId);
    }

    return {
      channelId: channel.channelId,
      isFollowing: false,
      followersCount: channel.stats.followersCount,
    };
  }
}

export const mockChannelService = new MockChannelService();
