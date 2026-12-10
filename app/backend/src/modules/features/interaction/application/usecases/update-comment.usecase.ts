import { UpdateCommentReq } from '../../dtos/req.dto';
import { CommentItemRes } from '../../dtos/res.dto';

export interface UpdateCommentUseCase {
  /**
   * Tác giả chỉnh sửa nội dung bình luận.
   *
   * @param commentId - ID bình luận cần sửa.
   * @param authorId - ID tác giả thực hiện sửa.
   * @param dto - Nội dung mới.
   * @returns CommentItemRes sau khi cập nhật.
   */
  updateComment(
    commentId: string,
    authorId: string,
    dto: UpdateCommentReq,
  ): Promise<CommentItemRes> | CommentItemRes;
}
