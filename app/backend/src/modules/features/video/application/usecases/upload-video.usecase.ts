import { InitiateVideoUploadReq } from '../../dtos/req.dto';
import { InitiateVideoUploadRes } from '../../dtos/res.dto';

export interface UploadVideoUseCase {
  initiateUpload(
    authorId: string,
    req: InitiateVideoUploadReq,
  ): Promise<InitiateVideoUploadRes>;
}
