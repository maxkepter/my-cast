export const USER_BLOCK_QUERY_CONTRACT = Symbol('USER_BLOCK_QUERY_CONTRACT');

export interface UserBlockQueryContract {
  isUserBlocked(blockerId: string, targetUserId: string): Promise<boolean>;
}

export const MockUserBlockQueryContract: UserBlockQueryContract = {
  isUserBlocked: async (
    blockerId: string,
    targetUserId: string,
  ): Promise<boolean> =>
    blockerId === 'creator-uuid-1' && targetUserId === 'blocked-user-1',
};
