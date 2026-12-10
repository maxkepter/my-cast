export interface DeleteCommentUseCase {
  /**
   * Tác giả tự xóa bình luận, Creator/chủ video xóa bình luận vi phạm, hoặc Staff/Moderator/Admin ẩn bình luận.
   *
   * @param commentId - ID bình luận cần xóa.
   * @param currentUserId - ID người yêu cầu xóa.
   * @param currentUserRole - Vai trò của người yêu cầu xóa (tùy chọn).
   * @returns boolean - true nếu xóa thành công.
   */
  deleteComment(
    commentId: string,
    currentUserId: string,
    currentUserRole?: string,
  ): Promise<boolean> | boolean;
}
