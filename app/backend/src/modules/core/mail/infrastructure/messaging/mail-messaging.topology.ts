import { ExchangeType, ModuleTopology } from '../../../messaging';
import { UserRegisteredEvent } from '../../../../features/auth/domain/events/user-registered.event';
import { UserCreatedEvent } from '../../../../features/user/domain/events/user-created.event';

export const MAIL_USER_EVENTS_EXCHANGE = 'user.events';
export const MAIL_USER_REGISTERED_QUEUE = 'mail.user-registered.queue';
export const MAIL_USER_CREATED_QUEUE = 'mail.user-created.queue';

export const MAIL_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [
    {
      name: MAIL_USER_EVENTS_EXCHANGE,
      type: ExchangeType.TOPIC,
      options: { durable: true },
    },
  ],
  queues: [
    {
      queueName: MAIL_USER_REGISTERED_QUEUE,
      options: { durable: true },
      queueBindings: [
        {
          exchange: MAIL_USER_EVENTS_EXCHANGE,
          routingKey: UserRegisteredEvent.EVENT_NAME,
        },
      ],
    },
    {
      queueName: MAIL_USER_CREATED_QUEUE,
      options: { durable: true },
      queueBindings: [
        {
          exchange: MAIL_USER_EVENTS_EXCHANGE,
          routingKey: UserCreatedEvent.EVENT_NAME,
        },
      ],
    },
  ],
};
