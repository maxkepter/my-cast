export const USER_QUERY_CONTRACT = Symbol('USER_QUERY_CONTRACT');

export interface UserSummary {
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
}

export interface UserQueryContract {
  getUserSummary(userId: string): Promise<UserSummary | null>;
  getUsersByIds(userIds: string[]): Promise<UserSummary[]>;
}
