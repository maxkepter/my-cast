import { Logger } from '@nestjs/common';

export abstract class Handler<T> {
  protected readonly logger: Logger;

  protected constructor(context: string) {
    this.logger = new Logger(context);
  }

  abstract handle(data: T): Promise<void>;
}
