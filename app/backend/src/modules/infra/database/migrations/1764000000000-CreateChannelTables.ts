import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableIndex,
  TableUnique,
} from 'typeorm';

export class CreateChannelTables1764000000000 implements MigrationInterface {
  name = 'CreateChannelTables1764000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('channels'))) {
      await queryRunner.createTable(
        new Table({
          name: 'channels',
          columns: [
            {
              name: 'channelId',
              type: 'uuid',
              isPrimary: true,
              generationStrategy: 'uuid',
              default: 'uuid_generate_v4()',
            },
            { name: 'ownerId', type: 'uuid', isUnique: true },
            { name: 'name', type: 'varchar', length: '50' },
            { name: 'handle', type: 'varchar', length: '32', isUnique: true },
            { name: 'bio', type: 'text', default: "''" },
            { name: 'avatarUrl', type: 'text', default: "''" },
            { name: 'bannerUrl', type: 'text', default: "''" },
            {
              name: 'status',
              type: 'varchar',
              length: '20',
              default: "'ACTIVE'",
            },
            { name: 'followersCount', type: 'int', default: 0 },
            { name: 'totalVideos', type: 'int', default: 0 },
            { name: 'totalViews', type: 'int', default: 0 },
            { name: 'socialLinks', type: 'jsonb', isNullable: true },
            { name: 'createdAt', type: 'timestamptz', default: 'now()' },
            { name: 'updatedAt', type: 'timestamptz', default: 'now()' },
          ],
        }),
      );
    }

    if (!(await queryRunner.hasTable('channel_followers'))) {
      await queryRunner.createTable(
        new Table({
          name: 'channel_followers',
          columns: [
            {
              name: 'id',
              type: 'uuid',
              isPrimary: true,
              generationStrategy: 'uuid',
              default: 'uuid_generate_v4()',
            },
            { name: 'channelId', type: 'uuid' },
            { name: 'followerId', type: 'uuid' },
            { name: 'createdAt', type: 'timestamptz', default: 'now()' },
          ],
          uniques: [
            new TableUnique({
              name: 'UQ_channel_followers_channel_follower',
              columnNames: ['channelId', 'followerId'],
            }),
          ],
          indices: [
            new TableIndex({
              name: 'IDX_channel_followers_followerId',
              columnNames: ['followerId'],
            }),
          ],
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('channel_followers')) {
      await queryRunner.dropTable('channel_followers');
    }
    if (await queryRunner.hasTable('channels')) {
      await queryRunner.dropTable('channels');
    }
  }
}
