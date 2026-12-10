export const USER_BLOCK_QUERY_CONTRACT = Symbol('USER_BLOCK_QUERY_CONTRACT');

export interface UserBlockQueryContract {
  isUserBlocked(blockerId: string, targetUserId: string): Promise<boolean>;
}
