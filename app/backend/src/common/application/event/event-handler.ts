import { DomainEvent } from '../../domain/domain-event';
import { Handler } from '../handler';

export abstract class EventHandler<T extends DomainEvent> extends Handler<T> {}
