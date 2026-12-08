import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import {
  ChannelService,
  channelService,
  getChannelErrorMessage,
} from "./channel.service";
import {
  MockChannelHttpError,
  MockChannelService,
  mockChannels,
} from "./channel.mock";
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
  const originalEnv = process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL;
    service = new ChannelService();
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL = originalEnv;
    } else {
      delete process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL;
    }
  });

  it("exports a singleton channelService instance", () => {
    expect(channelService).toBeInstanceOf(ChannelService);
  });

  it("fetches own channel via GET /channels/me", async () => {
    const myChannel: ChannelDetailRes = mockChannels[0];
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: myChannel });

    const result = await service.getMyChannel();

    expect(apiClient.get).toHaveBeenCalledWith("/channels/me");
    expect(result).toEqual(myChannel);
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
    const target = mockChannels[1];
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: target });

    const result = await service.getChannel("@techarchlab");

    expect(apiClient.get).toHaveBeenCalledWith("/channels/%40techarchlab");
    expect(result).toEqual(target);
  });

  it("updates channel via PATCH /channels/:channelId", async () => {
    const updated: ChannelDetailRes = {
      ...mockChannels[0],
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

  it("delegates to mockChannelService when NEXT_PUBLIC_USE_MOCK_CHANNEL is true", async () => {
    process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL = "true";

    const result = await service.getMyChannel();

    expect(apiClient.get).not.toHaveBeenCalled();
    expect(result.channelId).toBe("ch-1001");
  });
});

describe("MockChannelService", () => {
  let mockService: MockChannelService;

  beforeEach(() => {
    mockService = new MockChannelService();
  });

  it("gets channel by handle case-insensitively and throws 404 when missing", async () => {
    const found = await mockService.getChannel("@TechArchLab");
    expect(found.channelId).toBe("ch-1002");

    await expect(mockService.getChannel("@missing")).rejects.toBeInstanceOf(
      MockChannelHttpError,
    );
  });

  it("updates own channel and rejects updating someone else's channel", async () => {
    const updated = await mockService.updateChannel("ch-1001", {
      name: "Renamed Studio",
      socialLinks: { website: "https://studio.mycast.dev" },
    });

    expect(updated.name).toBe("Renamed Studio");
    expect(updated.socialLinks?.website).toBe("https://studio.mycast.dev");

    await expect(
      mockService.updateChannel("ch-1002", { name: "Hijack" }),
    ).rejects.toMatchObject({
      response: { status: 403 },
    });
  });

  it("follows and unfollows channels statefully and prevents self-follow", async () => {
    await expect(mockService.followChannel("ch-1001")).rejects.toMatchObject({
      response: { status: 400 },
    });

    const followed = await mockService.followChannel("ch-1003");
    expect(followed).toEqual({
      channelId: "ch-1003",
      isFollowing: true,
      followersCount: 3151,
    });

    const subsAfterFollow = await mockService.getSubscriptions();
    expect(subsAfterFollow.some((s) => s.channelId === "ch-1003")).toBe(true);

    const unfollowed = await mockService.unfollowChannel("ch-1003");
    expect(unfollowed).toEqual({
      channelId: "ch-1003",
      isFollowing: false,
      followersCount: 3150,
    });
  });
});
