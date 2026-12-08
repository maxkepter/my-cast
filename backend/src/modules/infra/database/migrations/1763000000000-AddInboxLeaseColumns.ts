import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableIndex,
} from 'typeorm';

export class AddInboxLeaseColumns1763000000000 implements MigrationInterface {
  name = 'AddInboxLeaseColumns1763000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('inbox_messages'))) {
      return;
    }

    if (!(await queryRunner.hasColumn('inbox_messages', 'attemptId'))) {
      await queryRunner.addColumn(
        'inbox_messages',
        new TableColumn({
          name: 'attemptId',
          type: 'uuid',
          isNullable: true,
        }),
      );
    }

    if (!(await queryRunner.hasColumn('inbox_messages', 'lockedUntil'))) {
      await queryRunner.addColumn(
        'inbox_messages',
        new TableColumn({
          name: 'lockedUntil',
          type: 'timestamptz',
          isNullable: true,
        }),
      );
    }

    const table = await queryRunner.getTable('inbox_messages');
    const hasIndex = table?.indices.some(
      (index) => index.name === 'IDX_inbox_status_locked_until',
    );
    if (!hasIndex) {
      await queryRunner.createIndex(
        'inbox_messages',
        new TableIndex({
          name: 'IDX_inbox_status_locked_until',
          columnNames: ['status', 'lockedUntil'],
        }),
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('inbox_messages'))) {
      return;
    }

    const table = await queryRunner.getTable('inbox_messages');
    const hasIndex = table?.indices.some(
      (index) => index.name === 'IDX_inbox_status_locked_until',
    );
    if (hasIndex) {
      await queryRunner.dropIndex(
        'inbox_messages',
        'IDX_inbox_status_locked_until',
      );
    }

    if (await queryRunner.hasColumn('inbox_messages', 'lockedUntil')) {
      await queryRunner.dropColumn('inbox_messages', 'lockedUntil');
    }

    if (await queryRunner.hasColumn('inbox_messages', 'attemptId')) {
      await queryRunner.dropColumn('inbox_messages', 'attemptId');
    }
  }
}
