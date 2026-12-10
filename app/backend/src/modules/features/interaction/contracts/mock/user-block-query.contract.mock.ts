import { UserBlockQueryContract } from '../user-block-query.contract';

export const MockUserBlockQueryContract: UserBlockQueryContract = {
  isUserBlocked: async (
    blockerId: string,
    targetUserId: string,
  ): Promise<boolean> =>
    blockerId === 'creator-uuid-1' && targetUserId === 'blocked-user-1',
};
