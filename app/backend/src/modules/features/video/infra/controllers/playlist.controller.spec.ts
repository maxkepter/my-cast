import 'reflect-metadata';
import { PATH_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaylistController } from './playlist.controller';

describe('PlaylistController', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const playlistId = '22222222-2222-4222-8222-222222222222';
  const videoId = '33333333-3333-4333-8333-333333333333';

  let controller: PlaylistController;
  let playlistService: any;

  beforeEach(() => {
    playlistService = {
      createPlaylist: vi.fn().mockResolvedValue({ playlistId }),
      getPlayListByAuthorId: vi.fn().mockResolvedValue([]),
      addVideoToPlaylist: vi.fn().mockResolvedValue({ playlistId }),
      removeVideoFromPlaylist: vi.fn().mockResolvedValue({ playlistId }),
      watchPlaylist: vi.fn().mockResolvedValue({ playlistId }),
      updatePlaylist: vi.fn().mockResolvedValue({ playlistId }),
      deletePlaylist: vi.fn().mockResolvedValue(undefined),
    };
    controller = new PlaylistController(playlistService);
  });

  it('registers both playlists and api/playlists controller prefixes', () => {
    const pathMeta = Reflect.getMetadata(PATH_METADATA, PlaylistController);
    expect(pathMeta).toEqual(['playlists', 'api/playlists']);
  });

  it('delegates createPlaylist to PlaylistService', async () => {
    const body = { playlistName: 'Watch Later' } as any;
    await controller.createPlaylist(userId, body);
    expect(playlistService.createPlaylist).toHaveBeenCalledWith(userId, body);
  });

  it('delegates getMyPlaylists with and without pagination', async () => {
    await controller.getMyPlaylists(userId);
    expect(playlistService.getPlayListByAuthorId).toHaveBeenCalledWith(
      userId,
      userId,
    );

    const query = { page: 2, size: 5 } as any;
    await controller.getMyPlaylists(userId, query);
    expect(playlistService.getPlayListByAuthorId).toHaveBeenCalledWith(
      userId,
      userId,
      query,
    );
  });

  it('delegates getPlaylistsByAuthor including "me" alias', async () => {
    await controller.getPlaylistsByAuthor('me', userId);
    expect(playlistService.getPlayListByAuthorId).toHaveBeenCalledWith(
      'me',
      userId,
    );

    const query = { page: 1, size: 10 } as any;
    await controller.getPlaylistsByAuthor(userId, null, query);
    expect(playlistService.getPlayListByAuthorId).toHaveBeenCalledWith(
      userId,
      null,
      query,
    );
  });

  it('delegates addVideoToPlaylist with playlistId from route param', async () => {
    await controller.addVideoToPlaylist(userId, playlistId, {
      videoId,
    } as any);
    expect(playlistService.addVideoToPlaylist).toHaveBeenCalledWith(userId, {
      videoId,
      playlistId,
    });
  });

  it('delegates removeVideoFromPlaylist', async () => {
    await controller.removeVideoFromPlaylist(userId, playlistId, videoId);
    expect(playlistService.removeVideoFromPlaylist).toHaveBeenCalledWith(
      userId,
      playlistId,
      videoId,
    );
  });

  it('delegates getPlaylist', async () => {
    await controller.getPlaylist(playlistId, null);
    expect(playlistService.watchPlaylist).toHaveBeenCalledWith(
      playlistId,
      null,
    );
  });

  it('delegates updatePlaylist', async () => {
    const req = { playlistName: 'Renamed', videoIds: [videoId] } as any;
    await controller.updatePlaylist(userId, playlistId, req);
    expect(playlistService.updatePlaylist).toHaveBeenCalledWith(
      userId,
      playlistId,
      req,
    );
  });

  it('delegates deletePlaylist', async () => {
    await controller.deletePlaylist(userId, playlistId);
    expect(playlistService.deletePlaylist).toHaveBeenCalledWith(
      userId,
      playlistId,
    );
  });
});
