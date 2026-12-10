import { CompleteVideoUploadReq } from '../../dtos/req.dto';
import { CompleteVideoUploadRes } from '../../dtos/res.dto';

export interface CompleteVideoUploadUseCase {
  completeUpload(
    authorId: string,
    req: CompleteVideoUploadReq,
  ): Promise<CompleteVideoUploadRes>;
}
