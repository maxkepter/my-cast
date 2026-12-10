import type { User } from '../domain/entities/user.entity';

export const USER_QUERY_CONTRACT = Symbol('USER_QUERY_CONTRACT');

export class UserSummaryRes {
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;

  static of(user: User): UserSummaryRes {
    const res = new UserSummaryRes();
    res.userId = user.userId;
    res.username = user.username;
    res.displayName = user.profile?.displayName ?? user.username;
    res.avatar = user.profile?.avatar;
    return res;
  }
}

export interface UserQueryContract {
  getUserSummary(userId: string): Promise<UserSummaryRes | null>;
  getUsersByIds(userIds: string[]): Promise<UserSummaryRes[]>;
}
