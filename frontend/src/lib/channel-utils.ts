import { channelService } from "@/services/channel.service";
import { ChannelDetailRes } from "@/types/channel";
import { WatchVideoRes } from "@/types/video";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeChannelIdentifier(rawHandle: string): string {
  let decoded = rawHandle;
  try {
    decoded = decodeURIComponent(rawHandle);
  } catch {
    decoded = rawHandle;
  }
  const trimmed = decoded.trim();
  if (
    !trimmed ||
    trimmed.startsWith("@") ||
    UUID_REGEX.test(trimmed) ||
    trimmed.startsWith("ch-")
  ) {
    return trimmed;
  }
  return `@${trimmed}`;
}

export function getChannelHref(
  channel?: { handle?: string | null; ownerId?: string } | null,
  fallbackAuthorId?: string,
): string {
  const identifier =
    channel?.handle || channel?.ownerId || fallbackAuthorId || "";
  return identifier ? `/channel/${encodeURIComponent(identifier)}` : "/channel";
}

export async function resolveWatchChannel(
  watched: WatchVideoRes,
): Promise<ChannelDetailRes | null> {
  if (watched.channel) {
    return {
      channelId: watched.channel.channelId,
      ownerId: watched.channel.ownerId,
      name: watched.channel.name,
      handle: watched.channel.handle,
      bio: "",
      avatarUrl: watched.channel.avatarUrl,
      bannerUrl: "",
      stats: {
        followersCount: watched.channel.followersCount,
        videosCount: 0,
      },
      isFollowedByViewer: watched.channel.isFollowedByViewer,
    };
  }

  if (!watched.authorId) {
    return null;
  }

  try {
    return await channelService.getChannel(watched.authorId);
  } catch {
    return null;
  }
}
