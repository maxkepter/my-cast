import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import {
  ChannelService,
  channelService,
  getChannelErrorMessage,
} from "./channel.service";
import {
  ChannelDetailRes,
  FollowStatusRes,
  SubscribedChannelRes,
} from "@/types/channel";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const sampleChannel: ChannelDetailRes = {
  channelId: "ch-1001",
  ownerId: "u-owner-1",
  name: "MyCast Studio",
  handle: "@mycaststudio",
  bio: "Official MyCast engineering channel",
  avatarUrl: "",
  bannerUrl: "",
  stats: {
    followersCount: 12500,
    videosCount: 48,
    totalViews: 500000,
  },
  isFollowedByViewer: false,
};

const sampleOtherChannel: ChannelDetailRes = {
  channelId: "ch-1002",
  ownerId: "u-creator-1",
  name: "Tech Architecture Lab",
  handle: "@techarchlab",
  bio: "Deep dive into NestJS and Next.js",
  avatarUrl: "",
  bannerUrl: "",
  stats: {
    followersCount: 8420,
    videosCount: 42,
    totalViews: 210000,
  },
  isFollowedByViewer: true,
};

describe("getChannelErrorMessage", () => {
  it("handles 400 with backend string, array, and fallback", () => {
    expect(
      getChannelErrorMessage({
        response: {
          status: 400,
          data: { message: "You cannot follow your own channel" },
        },
      }),
    ).toBe("You cannot follow your own channel");

    expect(
      getChannelErrorMessage({
        response: {
          status: 400,
          data: { message: ["name must be between 3 and 50 characters"] },
        },
      }),
    ).toBe("name must be between 3 and 50 characters");

    expect(
      getChannelErrorMessage({
        response: { status: 400, data: {} },
      }),
    ).toBe("Invalid channel request. Please check your input and try again.");
  });

  it("handles 401, 403, 404, and 409 status codes", () => {
    expect(
      getChannelErrorMessage({
        response: { status: 401, data: {} },
      }),
    ).toBe("Please sign in to perform this action.");

    expect(
      getChannelErrorMessage({
        response: { status: 403, data: {} },
      }),
    ).toBe("You do not have permission to modify this channel.");

    expect(
      getChannelErrorMessage({
        response: { status: 404, data: {} },
      }),
    ).toBe("Channel not found.");

    expect(
      getChannelErrorMessage({
        response: { status: 409, data: { message: "Handle already exists" } },
      }),
    ).toBe("Handle already exists");
  });

  it("falls back to Error.message or default when error is nullish", () => {
    expect(getChannelErrorMessage(null)).toBe("An unexpected error occurred.");
    expect(getChannelErrorMessage(new Error("Network Timeout"))).toBe(
      "Network Timeout",
    );
  });
});

describe("ChannelService", () => {
  let service: ChannelService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ChannelService();
  });

  it("exports a singleton channelService instance", () => {
    expect(channelService).toBeInstanceOf(ChannelService);
  });

  it("fetches own channel via GET /channels/me", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: sampleChannel });

    const result = await service.getMyChannel();

    expect(apiClient.get).toHaveBeenCalledWith("/channels/me");
    expect(result).toEqual(sampleChannel);
  });

  it("fetches subscribed channels via GET /channels/subscriptions", async () => {
    const subscriptions: SubscribedChannelRes[] = [
      {
        channelId: "ch-1002",
        ownerId: "u-creator-1",
        name: "Tech Architecture Lab",
        handle: "@techarchlab",
        avatarUrl: "",
        followersCount: 8420,
        totalVideos: 42,
        followedAt: "2026-12-01T10:00:00.000Z",
      },
    ];
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: subscriptions });

    const result = await service.getSubscriptions();

    expect(apiClient.get).toHaveBeenCalledWith("/channels/subscriptions");
    expect(result).toEqual(subscriptions);
  });

  it("fetches channel by handle or id via GET /channels/:identifier", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: sampleOtherChannel,
    });

    const result = await service.getChannel("@techarchlab");

    expect(apiClient.get).toHaveBeenCalledWith("/channels/%40techarchlab");
    expect(result).toEqual(sampleOtherChannel);
  });

  it("updates channel via PATCH /channels/:channelId", async () => {
    const updated: ChannelDetailRes = {
      ...sampleChannel,
      name: "MyCast Updated",
      bio: "Updated bio",
    };
    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: updated });

    const result = await service.updateChannel("ch-1001", {
      name: "MyCast Updated",
      bio: "Updated bio",
    });

    expect(apiClient.patch).toHaveBeenCalledWith("/channels/ch-1001", {
      name: "MyCast Updated",
      bio: "Updated bio",
    });
    expect(result).toEqual(updated);
  });

  it("follows a channel via POST /channels/:channelId/follow", async () => {
    const followRes: FollowStatusRes = {
      channelId: "ch-1003",
      isFollowing: true,
      followersCount: 3151,
    };
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: followRes });

    const result = await service.followChannel("ch-1003");

    expect(apiClient.post).toHaveBeenCalledWith("/channels/ch-1003/follow");
    expect(result).toEqual(followRes);
  });

  it("unfollows a channel via DELETE /channels/:channelId/follow", async () => {
    const unfollowRes: FollowStatusRes = {
      channelId: "ch-1002",
      isFollowing: false,
      followersCount: 8419,
    };
    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: unfollowRes });

    const result = await service.unfollowChannel("ch-1002");

    expect(apiClient.delete).toHaveBeenCalledWith("/channels/ch-1002/follow");
    expect(result).toEqual(unfollowRes);
  });

  it("propagates API errors without swallowing them", async () => {
    const apiError = {
      response: {
        status: 404,
        data: { message: "Channel not found" },
      },
    };
    vi.mocked(apiClient.get).mockRejectedValueOnce(apiError);

    await expect(service.getChannel("@unknown")).rejects.toEqual(apiError);
  });
});
