import { UserRes } from '../../dtos/res.dto';
import { UserCreateReq } from '../../dtos/req.dto';

export interface UserCreatUsecase {
  createUser(req: UserCreateReq): Promise<UserRes> | UserRes;
}
