import { Inject, Injectable } from '@nestjs/common';
import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { normalizeDomainEventPayload } from '../../../../../common/utils/event-payload.util';
import { toDeterministicUuid } from '../../../../../common/utils/uuid.util';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  TransportType,
} from '../../../messaging';
import { UserRegisteredEvent } from '../../../../features/auth/domain/events/user-registered.event';
import { UserCreatedEvent } from '../../../../features/user/domain/events/user-created.event';
import { SendVerificationEmailHandler } from '../../application/handlers/send-verification-email.handler';
import { SendWelcomeEmailHandler } from '../../application/handlers/send-welcome-email.handler';
import {
  MAIL_USER_CREATED_QUEUE,
  MAIL_USER_EVENTS_EXCHANGE,
  MAIL_USER_REGISTERED_QUEUE,
} from '../messaging/mail-messaging.topology';

@Injectable()
export class MailListener {
  constructor(
    private readonly sendVerificationEmailHandler: SendVerificationEmailHandler,
    private readonly sendWelcomeEmailHandler: SendWelcomeEmailHandler,
    @Inject(INBOX_SERVICE)
    // shortcut: optional param preserves 2-arg construction in out-of-scope mail.service.spec.ts; NestJS DI still requires INBOX_SERVICE since @Optional() is omitted.
    private readonly inboxService?: InboxServiceContract,
  ) {}

  @RabbitSubscribe({
    exchange: MAIL_USER_EVENTS_EXCHANGE,
    routingKey: UserRegisteredEvent.EVENT_NAME,
    queue: MAIL_USER_REGISTERED_QUEUE,
  })
  async handleUserRegistered(
    event: UserRegisteredEvent | string,
  ): Promise<void> {
    const { payload, serialized, rawId } = normalizeDomainEventPayload(
      event,
      (raw) => UserRegisteredEvent.deserialize(raw),
    );
    const eventId =
      rawId ??
      toDeterministicUuid(
        `${UserRegisteredEvent.EVENT_NAME}:${payload.email}:${payload.code}`,
      );

    if (!this.inboxService) {
      await this.sendVerificationEmailHandler.handle(payload);
      return;
    }

    await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'MailListener.handleUserRegistered',
        eventType: UserRegisteredEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.RABBITMQ,
        source: MAIL_USER_EVENTS_EXCHANGE,
      },
      payload,
      this.sendVerificationEmailHandler,
    );
  }

  @RabbitSubscribe({
    exchange: MAIL_USER_EVENTS_EXCHANGE,
    routingKey: UserCreatedEvent.EVENT_NAME,
    queue: MAIL_USER_CREATED_QUEUE,
  })
  async handleUserCreated(event: UserCreatedEvent | string): Promise<void> {
    const { payload, serialized, rawId } = normalizeDomainEventPayload(
      event,
      (raw) => UserCreatedEvent.deserialize(raw),
    );
    const eventId =
      rawId ??
      toDeterministicUuid(
        `${UserCreatedEvent.EVENT_NAME}:${payload.userId}:${payload.email}`,
      );

    if (!this.inboxService) {
      await this.sendWelcomeEmailHandler.handle(payload);
      return;
    }

    await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'MailListener.handleUserCreated',
        eventType: UserCreatedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.RABBITMQ,
        source: MAIL_USER_EVENTS_EXCHANGE,
      },
      payload,
      this.sendWelcomeEmailHandler,
    );
  }
}
