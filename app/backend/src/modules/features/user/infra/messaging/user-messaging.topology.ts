import { ModuleTopology, TransportType } from '../../../../core/messaging';
import { UserUpdatedEvent } from '../../domain/events/user-updated.event';

export const USER_SERVICE_GROUP = 'user-service-group';

export const USER_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [],
  queues: [],
  routes: [
    {
      eventType: UserUpdatedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: UserUpdatedEvent.EVENT_NAME,
    },
  ],
};
