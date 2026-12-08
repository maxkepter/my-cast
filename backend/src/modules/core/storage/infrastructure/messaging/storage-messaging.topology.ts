import {
  ExchangeType,
  ModuleTopology,
  TransportType,
} from '../../../messaging';
import { DeleteStorageEvent } from '../../domain/events/delete-storage.event';

export const STORAGE_DELETE_DLX = 'storage.delete.dlx';
export const STORAGE_DELETE_DLQ = 'storage.delete.dlq';
export const STORAGE_DELETE_QUEUE_ARGUMENTS = {
  'x-dead-letter-exchange': STORAGE_DELETE_DLX,
  'x-dead-letter-routing-key': STORAGE_DELETE_DLQ,
};

export const STORAGE_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [
    {
      name: 'storage.events',
      type: ExchangeType.TOPIC,
      options: { durable: true },
    },
    {
      name: STORAGE_DELETE_DLX,
      type: ExchangeType.DIRECT,
      options: { durable: true },
    },
  ],
  routes: [
    {
      transport: TransportType.RABBITMQ,
      destination: 'storage.events',
      eventType: DeleteStorageEvent.EVENT_NAME,
    },
  ],
  queues: [
    {
      queueName: 'storage.delete.queue',
      options: { durable: true, arguments: STORAGE_DELETE_QUEUE_ARGUMENTS },
      queueBindings: [
        {
          exchange: 'storage.events',
          routingKey: DeleteStorageEvent.EVENT_NAME,
        },
      ],
    },
    {
      queueName: STORAGE_DELETE_DLQ,
      options: { durable: true },
      queueBindings: [
        { exchange: STORAGE_DELETE_DLX, routingKey: STORAGE_DELETE_DLQ },
      ],
    },
  ],
};
