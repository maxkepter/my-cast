import { Inject, Injectable, Logger } from '@nestjs/common';
import { DeleteStorageEvent } from '../../domain/events/delete-storage.event';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import {
  STORAGE_CONTRACT,
  StorageContract,
} from '../../contracts/storage.contract';

@Injectable()
export class DeleteStorageHandler implements EventHandler<DeleteStorageEvent> {
  private readonly logger = new Logger(DeleteStorageHandler.name);

  constructor(
    @Inject(STORAGE_CONTRACT)
    private readonly storageService: StorageContract,
  ) {}

  async handle(event: DeleteStorageEvent): Promise<void> {
    const storageIds = event?.storageIds ?? event?.keys ?? [];
    if (!storageIds.length) {
      return;
    }

    this.logger.log(
      `Handling storage delete for IDs: ${storageIds.join(', ')}`,
    );

    const results = await Promise.allSettled(
      storageIds.map((storageId) => this.storageService.delete(storageId)),
    );
    const failures = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failures.length) {
      throw new AggregateError(
        failures.map((failure) => failure.reason),
        'Storage deletion failed',
      );
    }
  }
}
