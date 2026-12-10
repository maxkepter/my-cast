import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEventsHandler } from './application/handlers/user-events.handler';
import { UserService } from './application/services/user.service';
import { USER_QUERY_CONTRACT } from './contracts/user-query.contract';
import { User } from './domain/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [],
  providers: [
    UserService,
    UserEventsHandler,
    { provide: USER_QUERY_CONTRACT, useExisting: UserService },
  ],
  exports: [UserService, USER_QUERY_CONTRACT],
})
export class UserModule {}
