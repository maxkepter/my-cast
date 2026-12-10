import { apiClient } from "@/lib/api-client";
import { extractApiErrorMessage } from "../lib/http-error";
import {
  ChannelDetailRes,
  ChannelServiceContract,
  FollowStatusRes,
  SubscribedChannelRes,
  UpdateChannelReq,
} from "@/types/channel";

export function getChannelErrorMessage(error: unknown): string {
  return extractApiErrorMessage(error, {
    nullishFallback: "An unexpected error occurred.",
    fallback:
      "An unexpected error occurred while processing your channel request.",
    statusMessages: {
      400: "Invalid channel request. Please check your input and try again.",
      401: "Please sign in to perform this action.",
      403: "You do not have permission to modify this channel.",
      404: "Channel not found.",
      409: "Channel conflict occurred.",
    },
  });
}

export class ChannelService implements ChannelServiceContract {
  async getMyChannel(): Promise<ChannelDetailRes> {
    const response = await apiClient.get<ChannelDetailRes>("/channels/me");
    return response.data;
  }

  async getSubscriptions(): Promise<SubscribedChannelRes[]> {
    const response = await apiClient.get<SubscribedChannelRes[]>(
      "/channels/subscriptions",
    );
    return response.data;
  }

  async getChannel(identifier: string): Promise<ChannelDetailRes> {
    const response = await apiClient.get<ChannelDetailRes>(
      `/channels/${encodeURIComponent(identifier)}`,
    );
    return response.data;
  }

  async updateChannel(
    channelId: string,
    req: UpdateChannelReq,
  ): Promise<ChannelDetailRes> {
    const response = await apiClient.patch<ChannelDetailRes>(
      `/channels/${channelId}`,
      req,
    );
    return response.data;
  }

  async followChannel(channelId: string): Promise<FollowStatusRes> {
    const response = await apiClient.post<FollowStatusRes>(
      `/channels/${channelId}/follow`,
    );
    return response.data;
  }

  async unfollowChannel(channelId: string): Promise<FollowStatusRes> {
    const response = await apiClient.delete<FollowStatusRes>(
      `/channels/${channelId}/follow`,
    );
    return response.data;
  }
}

export const channelService = new ChannelService();
