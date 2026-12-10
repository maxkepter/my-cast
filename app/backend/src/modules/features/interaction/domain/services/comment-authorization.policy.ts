import { Comment } from '../entities/comment.entity';
import { Role } from '../../../auth/contracts/auth.contract';

export class CommentAuthorizationPolicy {
  /**
   * Kiểm tra quyền xóa bình luận:
   * - Tác giả bình luận có quyền tự xóa (`currentUserId === comment.authorId`)
   * - Chủ sở hữu video có quyền kiểm duyệt xóa bình luận trên video của mình (`currentUserId === videoAuthorId`)
   * - Staff/Moderator/Admin có quyền ẩn bình luận vi phạm (`Role.ADMIN`, `Role.MODERATOR`, `'STAFF'`)
   *
   * @param comment - Entity bình luận cần xóa
   * @param currentUserId - ID người dùng đang yêu cầu xóa
   * @param videoAuthorId - ID chủ video sở hữu bình luận đó (lấy qua VideoQueryContract)
   * @param currentUserRole - Vai trò của người dùng đang yêu cầu xóa
   * @returns boolean - true nếu được phép xóa, ngược lại false
   */
  static canDelete(
    comment: Comment,
    currentUserId: string,
    videoAuthorId: string,
    currentUserRole?: string,
  ): boolean {
    if (!comment || !currentUserId || !videoAuthorId) {
      return false;
    }
    const isAuthor = comment.authorId === currentUserId;
    const isVideoOwner = videoAuthorId === currentUserId;
    const isStaffOrMod =
      currentUserRole !== undefined &&
      [Role.ADMIN as string, Role.MODERATOR as string, 'STAFF'].includes(
        currentUserRole,
      );
    return isAuthor || isVideoOwner || isStaffOrMod;
  }
}
