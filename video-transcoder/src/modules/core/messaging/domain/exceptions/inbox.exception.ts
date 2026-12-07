export class InboxMaxRetriesExceededException extends Error {
  readonly code = 'INBOX_MAX_RETRIES_EXCEEDED';
  constructor(
    public readonly eventId: string,
    public readonly consumer: string,
    public readonly retryCount: number,
  ) {
    super(
      `Inbox max retries (${retryCount}) exceeded for event "${eventId}" on consumer "${consumer}"`,
    );
    this.name = 'InboxMaxRetriesExceededException';
  }
}

export class InboxBusyException extends Error {
  readonly code = 'INBOX_BUSY';
  constructor(
    public readonly eventId: string,
    public readonly consumer: string,
  ) {
    super(
      `Inbox event "${eventId}" is currently being processed by "${consumer}"`,
    );
    this.name = 'InboxBusyException';
  }
}

export class InboxOwnershipLostException extends Error {
  readonly code = 'INBOX_OWNERSHIP_LOST';
  constructor(
    public readonly eventId: string,
    public readonly consumer: string,
  ) {
    super(
      `Inbox ownership lost for event "${eventId}" on consumer "${consumer}"`,
    );
    this.name = 'InboxOwnershipLostException';
  }
}

export class InboxLeaseLostException extends Error {
  readonly code = 'INBOX_LEASE_LOST';
  constructor(eventId: string, consumer: string) {
    super(`Inbox lease lost for event "${eventId}" on consumer "${consumer}"`);
    this.name = 'InboxLeaseLostException';
  }
}
