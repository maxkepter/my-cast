import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './redis/redis.module';
import { RabbitmqModule } from './rabbitmq/rabbitmq.module';
import { BullmqModule } from './bullmq/bullmq.module';
import { MailerModule } from './mailer/mailer.module';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    RabbitmqModule,
    BullmqModule,
    MailerModule,
  ],
  controllers: [],
  providers: [],
  exports: [
    DatabaseModule,
    RedisModule,
    RabbitmqModule,
    BullmqModule,
    MailerModule,
  ],
})
export class InfrastructureModule {}
