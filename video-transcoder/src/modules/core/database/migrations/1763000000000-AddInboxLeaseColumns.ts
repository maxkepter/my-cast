import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInboxLeaseColumns1763000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "inbox_messages" ADD COLUMN IF NOT EXISTS "attemptId" uuid',
    );
    await queryRunner.query(
      'ALTER TABLE "inbox_messages" ADD COLUMN IF NOT EXISTS "lockedUntil" timestamptz',
    );
    await queryRunner.query(
      'CREATE INDEX IF NOT EXISTS "IDX_inbox_status_locked_until" ON "inbox_messages" ("status", "lockedUntil")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX IF EXISTS "IDX_inbox_status_locked_until"',
    );
    await queryRunner.query(
      'ALTER TABLE "inbox_messages" DROP COLUMN IF EXISTS "lockedUntil"',
    );
    await queryRunner.query(
      'ALTER TABLE "inbox_messages" DROP COLUMN IF EXISTS "attemptId"',
    );
  }
}
