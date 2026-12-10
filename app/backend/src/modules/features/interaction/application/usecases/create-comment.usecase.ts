import { CreateCommentReq } from '../../dtos/req.dto';
import { CommentItemRes } from '../../dtos/res.dto';

export interface CreateCommentUseCase {
  /**
   * Tạo bình luận gốc hoặc reply dưới video.
   *
   * @param authorId - ID người đăng bình luận.
   * @param dto - Thông tin tạo bình luận.
   * @returns CommentItemRes vừa được tạo.
   */
  createComment(
    authorId: string,
    dto: CreateCommentReq,
  ): Promise<CommentItemRes> | CommentItemRes;
}
