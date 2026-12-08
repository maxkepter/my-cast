import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageAdminNodes1761000000000 } from './migrations/1761000000000-StorageAdminNodes';
import { AddVideoProcessingMetadata1762000000000 } from './migrations/1762000000000-AddVideoProcessingMetadata';
import { AddInboxLeaseColumns1763000000000 } from './migrations/1763000000000-AddInboxLeaseColumns';
import { CreateVideoDailyViews1765000000000 } from './migrations/1765000000000-CreateVideoDailyViews';
import { AddSearchIndexes1766000000000 } from './migrations/1766000000000-AddSearchIndexes';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USERNAME', 'postgres'),
        password: config.get<string>('DB_PASSWORD', 'postgres'),
        database: config.get<string>('DB_DATABASE', 'my_cast'),
        autoLoadEntities: true,
        migrations: [
          StorageAdminNodes1761000000000,
          AddVideoProcessingMetadata1762000000000,
          AddInboxLeaseColumns1763000000000,
          CreateVideoDailyViews1765000000000,
          AddSearchIndexes1766000000000,
        ],
        migrationsRun: config.get<string>('DB_MIGRATIONS_RUN') === 'true',
        synchronize:
          config.get<string>('DB_SYNCHRONIZE') !== undefined
            ? config.get<string>('DB_SYNCHRONIZE') === 'true'
            : config.get<string>('NODE_ENV') !== 'production',
        logging: config.get<string>('DB_LOGGING') === 'true',
      }),
    }),
  ],
  controllers: [],
  providers: [],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
