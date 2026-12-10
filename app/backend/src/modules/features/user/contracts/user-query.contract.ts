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

export const MockUserQueryContract: UserQueryContract = {
  getUserSummary: async (userId: string) => ({
    userId,
    username: 'sample_user',
    displayName: 'Sample User',
    avatar: 'https://cdn.example.com/avatar.png',
  }),
  getUsersByIds: async (userIds: string[]) => {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    return uniqueIds.map((userId, index) => ({
      userId,
      username: `sample_user_${index + 1}`,
      displayName: `Sample User ${index + 1}`,
      avatar: 'https://cdn.example.com/avatar.png',
    }));
  },
};
