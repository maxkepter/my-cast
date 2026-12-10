import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  EventStreamServiceContract,
  OutboxRes,
} from '../../../../core/messaging';
import { MockStorageContract } from '../../../../core/storage/contracts/mock/storage.contract.mock';
import { Playlist } from '../../domain/entities/playlist.entity';
import { Video } from '../../domain/entities/video.entity';
import { PlaylistVisibility } from '../../domain/enums/playlist-visibility.enum';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { PlaylistCreatedEvent } from '../../domain/events/playlist-created.event';
import { PlaylistDeletedEvent } from '../../domain/events/playlist-deleted.event';
import { PlaylistUpdatedEvent } from '../../domain/events/playlist-updated.event';
import { VideoAddedToPlaylistEvent } from '../../domain/events/video-added-to-playlist.event';
import { VideoRemovedFromPlaylistEvent } from '../../domain/events/video-removed-from-playlist.event';
import { VideoPlaybackPolicy } from '../../domain/policies/video-playback.policy';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { PlaylistService } from './playlist.service';
import { VideoAssetUrlService } from './video-asset-url.service';

describe('PlaylistService', () => {
  const authorId = '11111111-1111-4111-8111-111111111111';
  const otherAuthorId = '22222222-2222-4222-8222-222222222222';
  const strangerId = '33333333-3333-4333-8333-333333333333';
  const playlistId = '44444444-4444-4444-8444-444444444444';

  let service: PlaylistService;
  let playlistRepo: any;
  let videoRepo: any;
  let publishMock: ReturnType<
    typeof vi.fn<EventStreamServiceContract['publish']>
  >;
  let eventStreamService: EventStreamServiceContract;
  let storage: any;

  const mockPlaylist = (visibility = PlaylistVisibility.PUBLIC) =>
    Playlist.create(
      playlistId,
      authorId,
      'My Playlist',
      'Playlist Description',
      visibility,
      ['v-1', 'v-2'],
    );

  const mockVideo = (
    id: string,
    visibility = VideoVisibility.PUBLIC,
    vAuthorId = authorId,
    status = VideoStatus.PROCESSED,
    scheduledAt?: Date,
  ) => {
    const v = Video.create(
      id,
      vAuthorId,
      `Desc ${id}`,
      `Title ${id}`,
      `videos/${id}/thumbnail.jpg`,
      `videos/${id}/video.mp4`,
      100,
      VideoConfig.create(visibility, true, scheduledAt),
      10,
      2,
      status,
    );
    v.processingMetadata = {
      processedEventId: 'evt-1',
      masterPlaylistKey: `videos/${id}/hls/master.m3u8`,
      thumbnailKey: `videos/${id}/thumbnails/thumb.jpg`,
      storyboardVttKey: `videos/${id}/storyboard/storyboard.vtt`,
      storyboardSpriteKeys: [],
      previewKey: `videos/${id}/previews/preview.mp4`,
      renditions: ['720p'],
      duration: 95,
      width: 1280,
      height: 720,
    };
    return v;
  };

  beforeEach(() => {
    playlistRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      findAndCount: vi.fn(),
      delete: vi.fn().mockResolvedValue({ affected: 1 }),
      save: vi.fn((entity) =>
        Promise.resolve({
          ...entity,
          playlistId: entity.playlistId || 'pl-created-id',
        }),
      ),
    };

    videoRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
    };

    publishMock = vi
      .fn<EventStreamServiceContract['publish']>()
      .mockResolvedValue([
        {
          id: 'outbox-1',
          eventId: 'evt-1',
          eventType: 'playlist.created',
        } as OutboxRes,
      ]);
    eventStreamService = {
      publish: publishMock,
      publishMany: vi.fn().mockResolvedValue([]),
    };

    storage = {
      ...MockStorageContract,
      getPublicPresignedDownloadUrl: vi.fn(async (key: string) => ({
        storageId: key,
        key,
        url: `https://public-s3.local/${key}?sig=1`,
        expiresIn: 3600,
      })),
    };

    service = new PlaylistService(
      playlistRepo,
      videoRepo,
      eventStreamService,
      new VideoAssetUrlService(storage),
      new VideoPlaybackPolicy(),
    );
  });

  describe('createPlaylist', () => {
    it('throws ConflictException when playlist name already exists for author', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.createPlaylist(authorId, {
          playlistName: 'My Playlist',
          visibility: PlaylistVisibility.PUBLIC,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('creates playlist with full metadata and publishes PlaylistCreatedEvent', async () => {
      playlistRepo.findOne.mockResolvedValue(null);

      const res = await service.createPlaylist(authorId, {
        playlistName: 'Brand New Playlist',
        playlistDescription: 'Desc',
        visibility: PlaylistVisibility.UNLISTED,
      });

      expect(res.playlistName).toBe('Brand New Playlist');
      expect(res.authorId).toBe(authorId);
      expect(res.visibility).toBe(PlaylistVisibility.UNLISTED);
      expect(res.videoCount).toBe(0);
      expect(playlistRepo.save).toHaveBeenCalled();
      expect(publishMock).toHaveBeenCalledWith(
        expect.any(PlaylistCreatedEvent),
      );
    });
  });

  describe('updatePlaylist', () => {
    it('throws NotFoundException when playlist does not exist', async () => {
      playlistRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updatePlaylist(authorId, playlistId, { playlistName: 'New' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when non-owner tries to update', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.updatePlaylist(strangerId, playlistId, { playlistName: 'New' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ConflictException when renaming to an existing playlist name', async () => {
      playlistRepo.findOne
        .mockResolvedValueOnce(mockPlaylist())
        .mockResolvedValueOnce(
          Playlist.create(
            'other-pl',
            authorId,
            'Existing',
            '',
            PlaylistVisibility.PUBLIC,
            [],
          ),
        );

      await expect(
        service.updatePlaylist(authorId, playlistId, {
          playlistName: 'Existing',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException when reordering with unknown videoId', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.updatePlaylist(authorId, playlistId, {
          videoIds: ['v-1', 'unknown-v'],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updates metadata, reorders videos preserving remaining items, and emits PlaylistUpdatedEvent', async () => {
      const pl = mockPlaylist();
      playlistRepo.findOne
        .mockResolvedValueOnce(pl)
        .mockResolvedValueOnce(null);
      videoRepo.find.mockResolvedValue([mockVideo('v-2'), mockVideo('v-1')]);

      const res = await service.updatePlaylist(authorId, playlistId, {
        playlistName: 'Updated Name',
        visibility: PlaylistVisibility.PRIVATE,
        videoIds: ['v-2'],
      });

      expect(pl.videoIds).toEqual(['v-2', 'v-1']);
      expect(res.playlistName).toBe('Updated Name');
      expect(res.visibility).toBe(PlaylistVisibility.PRIVATE);
      expect(res.videos?.map((v) => v.videoId)).toEqual(['v-2', 'v-1']);
      expect(publishMock).toHaveBeenCalledWith(
        expect.any(PlaylistUpdatedEvent),
      );
    });
  });

  describe('deletePlaylist', () => {
    it('throws ForbiddenException when non-owner tries to delete', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.deletePlaylist(strangerId, playlistId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deletes playlist and emits PlaylistDeletedEvent', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await service.deletePlaylist(authorId, playlistId);

      expect(playlistRepo.delete).toHaveBeenCalledWith({ playlistId });
      expect(publishMock).toHaveBeenCalledWith(
        expect.any(PlaylistDeletedEvent),
      );
    });
  });

  describe('addVideoToPlaylist', () => {
    it('throws NotFoundException when playlist not found', async () => {
      playlistRepo.findOne.mockResolvedValue(null);

      await expect(
        service.addVideoToPlaylist(authorId, {
          playlistId: 'pl-missing',
          videoId: 'v-1',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when user is not playlist owner', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.addVideoToPlaylist(strangerId, {
          playlistId,
          videoId: 'v-1',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when adding PRIVATE video of another author', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());
      videoRepo.findOne.mockResolvedValue(
        mockVideo('v-3', VideoVisibility.PRIVATE, otherAuthorId),
      );

      await expect(
        service.addVideoToPlaylist(authorId, {
          playlistId,
          videoId: 'v-3',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when adding unpublished SCHEDULED video of another author', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());
      const future = new Date(Date.now() + 86_400_000);
      videoRepo.findOne.mockResolvedValue(
        mockVideo(
          'v-3',
          VideoVisibility.SCHEDULED,
          otherAuthorId,
          VideoStatus.PROCESSED,
          future,
        ),
      );

      await expect(
        service.addVideoToPlaylist(authorId, {
          playlistId,
          videoId: 'v-3',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('adds video and publishes VideoAddedToPlaylistEvent', async () => {
      const pl = mockPlaylist();
      playlistRepo.findOne.mockResolvedValue(pl);
      const v = mockVideo('v-3');
      videoRepo.findOne.mockResolvedValue(v);
      videoRepo.find.mockResolvedValue([mockVideo('v-1'), mockVideo('v-2'), v]);

      const res = await service.addVideoToPlaylist(authorId, {
        playlistId,
        videoId: 'v-3',
      });

      expect(pl.videoIds).toContain('v-3');
      expect(playlistRepo.save).toHaveBeenCalled();
      expect(publishMock).toHaveBeenCalledWith(
        expect.any(VideoAddedToPlaylistEvent),
      );
      expect(res.videos).toHaveLength(3);
      expect(res.videoCount).toBe(3);
    });
  });

  describe('removeVideoFromPlaylist', () => {
    it('throws ForbiddenException when non-owner removes video', async () => {
      playlistRepo.findOne.mockResolvedValue(mockPlaylist());

      await expect(
        service.removeVideoFromPlaylist(strangerId, playlistId, 'v-1'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('removes video and emits VideoRemovedFromPlaylistEvent', async () => {
      const pl = mockPlaylist();
      playlistRepo.findOne.mockResolvedValue(pl);
      videoRepo.find.mockResolvedValue([mockVideo('v-2')]);

      const res = await service.removeVideoFromPlaylist(
        authorId,
        playlistId,
        'v-1',
      );

      expect(pl.videoIds).toEqual(['v-2']);
      expect(res.videos).toHaveLength(1);
      expect(publishMock).toHaveBeenCalledWith(
        expect.any(VideoRemovedFromPlaylistEvent),
      );
    });
  });

  describe('watchPlaylist', () => {
    it('throws ForbiddenException when playlist is PRIVATE and viewer is not owner', async () => {
      playlistRepo.findOne.mockResolvedValue(
        mockPlaylist(PlaylistVisibility.PRIVATE),
      );

      await expect(
        service.watchPlaylist(playlistId, strangerId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('filters PRIVATE and non-PROCESSED videos for non-owners and signs publicUrl thumbnails + duration', async () => {
      const pl = Playlist.create(
        playlistId,
        authorId,
        'My Playlist',
        'Desc',
        PlaylistVisibility.PUBLIC,
        ['v-1', 'v-2', 'v-3'],
      );
      playlistRepo.findOne.mockResolvedValue(pl);
      videoRepo.find.mockResolvedValue([
        mockVideo(
          'v-1',
          VideoVisibility.PUBLIC,
          authorId,
          VideoStatus.PROCESSED,
        ),
        mockVideo(
          'v-2',
          VideoVisibility.PRIVATE,
          otherAuthorId,
          VideoStatus.PROCESSED,
        ),
        mockVideo(
          'v-3',
          VideoVisibility.PUBLIC,
          authorId,
          VideoStatus.PROCESSING,
        ),
      ]);

      const res = (await service.watchPlaylist(playlistId, strangerId)) as any;

      expect(res.videos).toHaveLength(1);
      expect(res.videos[0].videoId).toBe('v-1');
      expect(res.videos[0].thumbnail).toBe(
        'https://public-s3.local/videos/v-1/thumbnail.jpg?sig=1',
      );
      expect(res.videos[0].duration).toBe(95);
    });
  });

  describe('getPlayListByAuthorId', () => {
    it('resolves "me" alias for authenticated user', async () => {
      playlistRepo.find.mockResolvedValue([
        mockPlaylist(PlaylistVisibility.PRIVATE),
      ]);
      videoRepo.find.mockResolvedValue([]);

      const list = (await service.getPlayListByAuthorId(
        'me',
        authorId,
      )) as any[];

      expect(playlistRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { authorId } }),
      );
      expect(list).toHaveLength(1);
    });

    it('throws UnauthorizedException when guest passes "me"', async () => {
      await expect(service.getPlayListByAuthorId('me', null)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws BadRequestException when authorId is not a valid UUID', async () => {
      await expect(
        service.getPlayListByAuthorId('not-a-uuid', authorId),
      ).rejects.toThrow(BadRequestException);
    });

    it('filters only PUBLIC when viewer is not author', async () => {
      playlistRepo.find.mockResolvedValue([mockPlaylist()]);
      videoRepo.find.mockResolvedValue([]);

      await service.getPlayListByAuthorId(authorId, strangerId);

      expect(playlistRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { authorId, visibility: PlaylistVisibility.PUBLIC },
        }),
      );
    });
  });
});
