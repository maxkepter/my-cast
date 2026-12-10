import { UserSummaryRes, type UserQueryContract } from '../user-query.contract';

export const MockUserQueryContract: UserQueryContract = {
  getUserSummary: async (userId: string) =>
    Object.assign(new UserSummaryRes(), {
      userId,
      username: 'sample_user',
      displayName: 'Sample User',
      avatar: 'https://cdn.example.com/avatar.png',
    }),
  getUsersByIds: async (userIds: string[]) => {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    return uniqueIds.map((userId, index) =>
      Object.assign(new UserSummaryRes(), {
        userId,
        username: `sample_user_${index + 1}`,
        displayName: `Sample User ${index + 1}`,
        avatar: 'https://cdn.example.com/avatar.png',
      }),
    );
  },
};
