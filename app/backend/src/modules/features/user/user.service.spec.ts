import { describe, expect, it, vi, beforeEach } from 'vitest';
import { In } from 'typeorm';
import { SyncUserAvatarHandler } from './application/handlers/sync-user-avatar.handler';
import { UserService } from './application/services/user.service';
import { MockUserQueryContract } from './contracts/mock/user-query.contract.mock';
import { User } from './domain/entities/user.entity';
import { Role } from './domain/enums/role.enum';
import { UserUpdatedEvent } from './domain/events/user-updated.event';
import { UserProfile } from './domain/value-objects/user-profile.vo';

function makeUser(overrides: Partial<User> = {}): User {
  const user = new User();
  user.userId = overrides.userId ?? 'user-1';
  user.username = overrides.username ?? 'alice';
  user.email = overrides.email ?? 'alice@example.com';
  user.role = overrides.role ?? Role.USER;
  user.isActive = overrides.isActive ?? true;
  user.profile =
    overrides.profile ??
    UserProfile.create('Alice Display', 'https://cdn.example.com/old.png');
  return user;
}

describe('UserService & SyncUserAvatarHandler', () => {
  let userRepo: {
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let eventStreamService: {
    publish: ReturnType<typeof vi.fn>;
  };
  let service: UserService;
  let handler: SyncUserAvatarHandler;

  beforeEach(() => {
    userRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(),
    };
    txRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (manager: unknown) => Promise<unknown>) =>
        cb({
          getRepository: () => txRepo,
        }),
      ),
    };
    eventStreamService = {
      publish: vi.fn().mockResolvedValue(undefined),
    };

    service = new UserService(
      userRepo as never,
      dataSource as never,
      eventStreamService as never,
    );
    handler = new SyncUserAvatarHandler(service);
  });

  describe('UserQueryContract', () => {
    it('getUserSummary returns UserSummary when user exists and null when missing', async () => {
      const user = makeUser({ userId: 'u-123' });
      userRepo.findOne.mockResolvedValueOnce(user);
      userRepo.findOne.mockResolvedValueOnce(null);

      const found = await service.getUserSummary('u-123');
      expect(found).toEqual({
        userId: 'u-123',
        username: 'alice',
        displayName: 'Alice Display',
        avatar: 'https://cdn.example.com/old.png',
      });

      const missing = await service.getUserSummary('u-404');
      expect(missing).toBeNull();

      const empty = await service.getUserSummary('');
      expect(empty).toBeNull();
    });

    it('getUsersByIds deduplicates IDs, skips empty arrays, and returns UserSummary[]', async () => {
      expect(await service.getUsersByIds(['', ''])).toEqual([]);
      expect(userRepo.find).not.toHaveBeenCalled();

      const u1 = makeUser({ userId: 'u-1', username: 'u1' });
      const u2 = makeUser({ userId: 'u-2', username: 'u2' });
      userRepo.find.mockResolvedValueOnce([u1, u2]);

      const result = await service.getUsersByIds(['u-1', 'u-2', 'u-1', '']);
      expect(userRepo.find).toHaveBeenCalledWith({
        where: { userId: In(['u-1', 'u-2']) },
      });
      expect(result).toHaveLength(2);
      expect(result[0].userId).toBe('u-1');
      expect(result[1].userId).toBe('u-2');
    });

    it('MockUserQueryContract returns deterministic summaries', async () => {
      const single = await MockUserQueryContract.getUserSummary('u-99');
      expect(single).toEqual({
        userId: 'u-99',
        username: 'sample_user',
        displayName: 'Sample User',
        avatar: 'https://cdn.example.com/avatar.png',
      });

      const batch = await MockUserQueryContract.getUsersByIds([
        'u-1',
        'u-1',
        '',
      ]);
      expect(batch).toEqual([
        {
          userId: 'u-1',
          username: 'sample_user_1',
          displayName: 'Sample User 1',
          avatar: 'https://cdn.example.com/avatar.png',
        },
      ]);
    });
  });

  describe('updateUser & UserUpdatedEvent', () => {
    it('emits UserUpdatedEvent when displayName or avatar is modified', async () => {
      const user = makeUser({ userId: 'u-1' });
      txRepo.findOne.mockResolvedValueOnce(user);
      txRepo.save.mockImplementationOnce(async (u: User) => u);

      await service.updateUser('u-1', {
        displayName: 'Alice New',
        avatar: 'https://cdn.example.com/new.png',
      });

      expect(eventStreamService.publish).toHaveBeenCalledTimes(1);
      const [payload] = eventStreamService.publish.mock.calls[0];
      expect(payload).toBeInstanceOf(UserUpdatedEvent);
      expect(payload.userId).toBe('u-1');
      expect(payload.displayName).toBe('Alice New');
      expect(payload.avatar).toBe('https://cdn.example.com/new.png');
    });

    it('does not emit UserUpdatedEvent when only email is modified', async () => {
      const user = makeUser({ userId: 'u-1', email: 'old@example.com' });
      txRepo.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce(null);
      txRepo.save.mockImplementationOnce(async (u: User) => u);

      await service.updateUser('u-1', { email: 'new@example.com' });

      expect(eventStreamService.publish).not.toHaveBeenCalled();
    });
  });

  describe('Avatar sync from ChannelModule', () => {
    it('syncAvatarFromChannel updates user avatar without emitting UserUpdatedEvent', async () => {
      const user = makeUser({ userId: 'u-1' });
      userRepo.findOne.mockResolvedValueOnce(user);
      userRepo.save.mockImplementationOnce(async (u: User) => u);

      await handler.handle({
        ownerId: 'u-1',
        channelId: 'ch-1',
        avatarUrl: 'https://cdn.example.com/channel-avatar.png',
      } as never);

      expect(user.profile.avatar).toBe(
        'https://cdn.example.com/channel-avatar.png',
      );
      expect(userRepo.save).toHaveBeenCalledWith(user);
      expect(eventStreamService.publish).not.toHaveBeenCalled();
    });

    it('skips save when avatar is unchanged or user is missing', async () => {
      const user = makeUser({ userId: 'u-1' });
      userRepo.findOne.mockResolvedValueOnce(user);

      await service.syncAvatarFromChannel(
        'u-1',
        'https://cdn.example.com/old.png',
      );
      expect(userRepo.save).not.toHaveBeenCalled();

      userRepo.findOne.mockResolvedValueOnce(null);
      await service.syncAvatarFromChannel(
        'u-missing',
        'https://cdn.example.com/new.png',
      );
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('SyncUserAvatarHandler ignores invalid payloads and rethrows DB errors', async () => {
      await handler.handle({
        ownerId: '',
        channelId: 'ch-1',
        avatarUrl: 'https://cdn.example.com/a.png',
      } as never);
      expect(userRepo.findOne).not.toHaveBeenCalled();

      userRepo.findOne.mockRejectedValueOnce(new Error('DB failure'));
      await expect(
        handler.handle({
          ownerId: 'u-1',
          channelId: 'ch-1',
          avatarUrl: 'https://cdn.example.com/a.png',
        } as never),
      ).rejects.toThrow('DB failure');
    });
  });
});
