import type { User } from '../domain/entities/user.entity';

export class UserProfileRes {
  displayName: string;
  avatar?: string;

  static of(
    profile?: { displayName?: string; avatar?: string } | null,
  ): UserProfileRes {
    const res = new UserProfileRes();
    res.displayName = profile?.displayName ?? '';
    res.avatar = profile?.avatar;
    return res;
  }
}

export class UserRes {
  userId: string;
  username: string;
  profile: UserProfileRes;
  role: string;
  email: string;

  static of(user: User): UserRes {
    const res = new UserRes();
    res.userId = user.userId;
    res.username = user.username;
    res.email = user.email;
    res.role = user.role;
    res.profile = UserProfileRes.of(user.profile);
    return res;
  }
}
