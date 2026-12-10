import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSearchIndexes1766000000000 implements MigrationInterface {
  name = 'AddSearchIndexes1766000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    let hasTrgm = false;
    await queryRunner.query(`
      DO $$
      BEGIN
        CREATE EXTENSION IF NOT EXISTS pg_trgm;
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END $$;
    `);

    const extRows = (await queryRunner.query(
      `SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm'`,
    )) as unknown[];
    hasTrgm = Array.isArray(extRows) && extRows.length > 0;

    if (await queryRunner.hasTable('videos')) {
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "IDX_videos_search_visibility" ON "videos" ("videoStatus", "visibility")`,
      );
      if (hasTrgm) {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_videos_title_trgm" ON "videos" USING GIN ("title" gin_trgm_ops)`,
        );
      } else {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_videos_title_lower" ON "videos" (lower("title"))`,
        );
      }
    }

    if (await queryRunner.hasTable('playlists')) {
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "IDX_playlists_search_visibility" ON "playlists" ("visibility")`,
      );
      if (hasTrgm) {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_playlists_title_trgm" ON "playlists" USING GIN ("title" gin_trgm_ops)`,
        );
      } else {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_playlists_title_lower" ON "playlists" (lower("title"))`,
        );
      }
    }

    if (await queryRunner.hasTable('channels')) {
      await queryRunner.query(
        `CREATE INDEX IF NOT EXISTS "IDX_channels_search_status" ON "channels" ("status")`,
      );
      if (hasTrgm) {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_channels_name_trgm" ON "channels" USING GIN ("name" gin_trgm_ops)`,
        );
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_channels_handle_trgm" ON "channels" USING GIN ("handle" gin_trgm_ops)`,
        );
      } else {
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_channels_name_lower" ON "channels" (lower("name"))`,
        );
        await queryRunner.query(
          `CREATE INDEX IF NOT EXISTS "IDX_channels_handle_lower" ON "channels" (lower("handle"))`,
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_channels_handle_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_channels_name_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_channels_handle_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_channels_name_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_channels_search_status"`);

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_playlists_title_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_playlists_title_trgm"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_playlists_search_visibility"`,
    );

    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_videos_title_lower"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_videos_title_trgm"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_videos_search_visibility"`,
    );
  }
}
