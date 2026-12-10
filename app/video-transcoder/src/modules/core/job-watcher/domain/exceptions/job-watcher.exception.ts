export class JobWatcherException extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class JobWatcherConfigurationException extends JobWatcherException {}

export class JobWatcherClosedException extends JobWatcherException {}
