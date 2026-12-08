import { UpdatePlaylistReq } from '../../dtos/req.dto';
import { PlaylistRes } from '../../dtos/res.dto';

export interface ManagePlaylistUseCase {
  updatePlaylist(
    authorId: string,
    playlistId: string,
    req: UpdatePlaylistReq,
  ): Promise<PlaylistRes>;

  deletePlaylist(authorId: string, playlistId: string): Promise<void>;

  removeVideoFromPlaylist(
    authorId: string,
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes>;
}
