import { Role } from '../../user/domain/enums/role.enum';
import { UserRes } from '../../user/dtos/dto.res';

export class JwtRes {
  sub: string;
  role: Role;

  static of(sub: string, role: Role): JwtRes {
    const res = new JwtRes();
    res.sub = sub;
    res.role = role;
    return res;
  }
}

export class TokenRes {
  accessToken: string;
  refreshToken: string;

  static of(accessToken: string, refreshToken: string): TokenRes {
    const res = new TokenRes();
    res.accessToken = accessToken;
    res.refreshToken = refreshToken;
    return res;
  }
}

export class AuthRes {
  accessToken: string;
  refreshToken: string;
  user: UserRes;

  static of(accessToken: string, refreshToken: string, user: UserRes): AuthRes {
    const res = new AuthRes();
    res.accessToken = accessToken;
    res.refreshToken = refreshToken;
    res.user = user;
    return res;
  }
}
