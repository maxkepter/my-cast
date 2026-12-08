import { apiClient } from "@/lib/api-client";
import {
  ChannelDetailRes,
  ChannelServiceContract,
  FollowStatusRes,
  SubscribedChannelRes,
  UpdateChannelReq,
} from "@/types/channel";
import { mockChannelService } from "./channel.mock";

export const isMockChannelEnabled = (): boolean => {
  return process.env.NEXT_PUBLIC_USE_MOCK_CHANNEL === "true";
};

interface HttpErrorShape {
  response?: {
    status?: number;
    data?: {
      code?: string;
      message?: string | string[];
    };
  };
  message?: string;
}

function formatBackendMessage(
  message: string | string[] | undefined,
): string | null {
  if (Array.isArray(message) && message.length > 0) {
    return message.join(", ");
  }
  if (typeof message === "string" && message.trim().length > 0) {
    return message;
  }
  return null;
}

export function getChannelErrorMessage(error: unknown): string {
  if (!error) {
    return "An unexpected error occurred.";
  }

  const err = error as HttpErrorShape;
  const status = err.response?.status;
  const backendMessage = formatBackendMessage(err.response?.data?.message);

  if (status === 400) {
    return (
      backendMessage ??
      "Invalid channel request. Please check your input and try again."
    );
  }

  if (status === 401) {
    return backendMessage ?? "Please sign in to perform this action.";
  }

  if (status === 403) {
    return (
      backendMessage ?? "You do not have permission to modify this channel."
    );
  }

  if (status === 404) {
    return backendMessage ?? "Channel not found.";
  }

  if (status === 409) {
    return backendMessage ?? "Channel conflict occurred.";
  }

  if (backendMessage) {
    return backendMessage;
  }

  if (typeof err.message === "string" && err.message.trim().length > 0) {
    return err.message;
  }

  return "An unexpected error occurred while processing your channel request.";
}

export class ChannelService implements ChannelServiceContract {
  async getMyChannel(): Promise<ChannelDetailRes> {
    if (isMockChannelEnabled()) {
      return mockChannelService.getMyChannel();
    }

    const response = await apiClient.get<ChannelDetailRes>("/channels/me");
    return response.data;
  }

  async getSubscriptions(): Promise<SubscribedChannelRes[]> {
    if (isMockChannelEnabled()) {
      return mockChannelService.getSubscriptions();
    }

    const response = await apiClient.get<SubscribedChannelRes[]>(
      "/channels/subscriptions",
    );
    return response.data;
  }

  async getChannel(identifier: string): Promise<ChannelDetailRes> {
    if (isMockChannelEnabled()) {
      return mockChannelService.getChannel(identifier);
    }

    const response = await apiClient.get<ChannelDetailRes>(
      `/channels/${encodeURIComponent(identifier)}`,
    );
    return response.data;
  }

  async updateChannel(
    channelId: string,
    req: UpdateChannelReq,
  ): Promise<ChannelDetailRes> {
    if (isMockChannelEnabled()) {
      return mockChannelService.updateChannel(channelId, req);
    }

    const response = await apiClient.patch<ChannelDetailRes>(
      `/channels/${channelId}`,
      req,
    );
    return response.data;
  }

  async followChannel(channelId: string): Promise<FollowStatusRes> {
    if (isMockChannelEnabled()) {
      return mockChannelService.followChannel(channelId);
    }

    const response = await apiClient.post<FollowStatusRes>(
      `/channels/${channelId}/follow`,
    );
    return response.data;
  }

  async unfollowChannel(channelId: string): Promise<FollowStatusRes> {
    if (isMockChannelEnabled()) {
      return mockChannelService.unfollowChannel(channelId);
    }

    const response = await apiClient.delete<FollowStatusRes>(
      `/channels/${channelId}/follow`,
    );
    return response.data;
  }
}

export const channelService = new ChannelService();
