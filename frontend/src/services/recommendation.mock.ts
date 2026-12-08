import {
  HomeRecommendationRes,
  RecommendedChannelRes,
  RecommendedVideoItemRes,
  RecommendationSourceTag,
  WatchRecommendationRes,
} from "@/types/recommendation";

const MOCK_CHANNELS: RecommendedChannelRes[] = [
  {
    channelId: "ch-mock-1",
    ownerId: "owner-mock-1",
    name: "MyCast Tech Hub",
    handle: "@mycasttech",
    avatarUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
  },
  {
    channelId: "ch-mock-2",
    ownerId: "owner-mock-2",
    name: "The Creative Developer",
    handle: "@creativedev",
    avatarUrl:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80",
  },
  {
    channelId: "ch-mock-3",
    ownerId: "owner-mock-3",
    name: "Studio Design Lab",
    handle: "@studiodesign",
    avatarUrl: "",
  },
  {
    channelId: "ch-mock-4",
    ownerId: "owner-mock-4",
    name: "Audio Master VN",
    handle: "@audiomastervn",
    avatarUrl:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop&q=80",
  },
];

const MOCK_THUMBNAILS = [
  "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1581291518633-83b4ebd1d83e?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80",
  "https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&auto=format&fit=crop&q=80",
];

const MOCK_TITLES = [
  "Kiến trúc NestJS 11 Clean Architecture & DDD cho hệ thống Streaming",
  "Podcast #48: Tương lai của AI Agentic Coding & OpenDesign",
  "Tối ưu hóa bộ đệm Cache đa lớp Redis & PostgreSQL Indexing",
  "Thiết kế giao diện Dark Media chuẩn Lime & Charcoal",
  "Xây dựng Worker Transcode HLS Adaptive Bitrate với FFmpeg & BullMQ",
  "Bí quyết vận hành kênh Podcast đạt 100.000 người đăng ký",
  "Phân tích hiệu năng Next.js 16 App Router với Streaming SSR",
  "Bảo mật chữ ký Presigned URL và Playback Token trong Video Platform",
];

function createMockVideoItem(
  index: number,
  source: RecommendationSourceTag,
  options?: {
    videoIdPrefix?: string;
    channelIndex?: number;
    watchedAt?: string;
  },
): RecommendedVideoItemRes {
  const channel =
    MOCK_CHANNELS[
      options?.channelIndex !== undefined
        ? options.channelIndex % MOCK_CHANNELS.length
        : index % MOCK_CHANNELS.length
    ];
  const prefix = options?.videoIdPrefix ?? "rec-video";
  const baseViews = Math.max(1200, (35 - (index % 30)) * 4320);
  const views7d = Math.max(400, Math.floor(baseViews * 0.65));
  const createdTime = new Date(
    Date.UTC(2026, 11, 8, 12, 0, 0) - index * 6 * 3600 * 1000,
  ).toISOString();

  return {
    videoId: `${prefix}-${index + 1}`,
    authorId: channel.ownerId,
    title: `${MOCK_TITLES[index % MOCK_TITLES.length]} (#${index + 1})`,
    description: `Video đề xuất chất lượng cao từ ${channel.name} trên nền tảng MyCast.`,
    thumbnail: MOCK_THUMBNAILS[index % MOCK_THUMBNAILS.length],
    views: baseViews,
    views7d,
    likesCount: Math.floor(baseViews * 0.08),
    sharesCount: Math.floor(baseViews * 0.015),
    durationSeconds: 420 + (index % 12) * 145,
    createdAt: createdTime,
    watchedAt: options?.watchedAt ?? null,
    source,
    channel,
  };
}

export const MOCK_TRENDING_7D_VIDEOS: RecommendedVideoItemRes[] = Array.from(
  { length: 30 },
  (_, idx) =>
    createMockVideoItem(idx, "TRENDING_7D", { videoIdPrefix: "trend-7d" }),
);

export const MOCK_SUBSCRIPTION_VIDEOS: RecommendedVideoItemRes[] = Array.from(
  { length: 12 },
  (_, idx) =>
    createMockVideoItem(idx, "SUBSCRIPTION", { videoIdPrefix: "sub-feed" }),
);

export const MOCK_RECENT_HISTORY_VIDEOS: RecommendedVideoItemRes[] = Array.from(
  { length: 10 },
  (_, idx) =>
    createMockVideoItem(idx, "WATCH_HISTORY", {
      videoIdPrefix: "history-vid",
      watchedAt: new Date(
        Date.UTC(2026, 11, 8, 18, 0, 0) - idx * 45 * 60 * 1000,
      ).toISOString(),
    }),
);

export const MOCK_CHANNEL_TRENDING_VIDEOS: RecommendedVideoItemRes[] =
  Array.from({ length: 20 }, (_, idx) =>
    createMockVideoItem(idx, "CHANNEL_TRENDING_7D", {
      videoIdPrefix: "channel-7d",
      channelIndex: 0,
    }),
  );

export class MockRecommendationService {
  async getHomeRecommendations(
    isAuthenticated = false,
  ): Promise<HomeRecommendationRes> {
    if (!isAuthenticated) {
      return {
        isAuthenticated: false,
        feedMode: "GUEST_TRENDING_7D",
        feed: MOCK_TRENDING_7D_VIDEOS.slice(0, 30),
        recentHistory: [],
      };
    }

    const mixedFeed = [
      ...MOCK_SUBSCRIPTION_VIDEOS,
      ...MOCK_TRENDING_7D_VIDEOS,
    ].slice(0, 30);

    return {
      isAuthenticated: true,
      feedMode: "SUBSCRIPTIONS_MIXED_TRENDING_7D",
      feed: mixedFeed,
      recentHistory: MOCK_RECENT_HISTORY_VIDEOS.slice(0, 10),
    };
  }

  async getWatchRecommendations(
    videoId: string,
  ): Promise<WatchRecommendationRes> {
    const combined = [
      ...MOCK_CHANNEL_TRENDING_VIDEOS,
      ...MOCK_TRENDING_7D_VIDEOS,
    ]
      .filter((item) => item.videoId !== videoId)
      .slice(0, 40);

    return {
      currentVideoId: videoId,
      channelOwnerId: MOCK_CHANNELS[0].ownerId,
      total: combined.length,
      items: combined,
    };
  }
}

export const mockRecommendationService = new MockRecommendationService();
