import { ModuleTopology, TransportType } from '../../../../core/messaging';
import { SearchExecutedEvent } from '../../domain/events/search-executed.event';

export const SEARCH_MESSAGING_TOPOLOGY: ModuleTopology = {
  routes: [
    {
      eventType: SearchExecutedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: SearchExecutedEvent.EVENT_NAME,
    },
  ],
};
