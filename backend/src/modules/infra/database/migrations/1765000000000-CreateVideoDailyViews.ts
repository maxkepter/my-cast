import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
  TableUnique,
} from 'typeorm';

export class CreateVideoDailyViews1765000000000 implements MigrationInterface {
  name = 'CreateVideoDailyViews1765000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('video_daily_views'))) {
      await queryRunner.createTable(
        new Table({
          name: 'video_daily_views',
          columns: [
            {
              name: 'id',
              type: 'uuid',
              isPrimary: true,
              generationStrategy: 'uuid',
              default: 'uuid_generate_v4()',
            },
            { name: 'videoId', type: 'uuid' },
            { name: 'viewDate', type: 'date' },
            { name: 'views', type: 'int', default: 0 },
            { name: 'updatedAt', type: 'timestamptz', default: 'now()' },
          ],
          uniques: [
            new TableUnique({
              name: 'UQ_video_daily_views_video_date',
              columnNames: ['videoId', 'viewDate'],
            }),
          ],
          indices: [
            new TableIndex({
              name: 'IDX_video_daily_views_date_video',
              columnNames: ['viewDate', 'videoId'],
            }),
          ],
        }),
      );

      if (await queryRunner.hasTable('videos')) {
        await queryRunner.createForeignKey(
          'video_daily_views',
          new TableForeignKey({
            name: 'FK_video_daily_views_videoId',
            columnNames: ['videoId'],
            referencedTableName: 'videos',
            referencedColumnNames: ['videoId'],
            onDelete: 'CASCADE',
          }),
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('video_daily_views')) {
      await queryRunner.dropTable('video_daily_views');
    }
  }
}
