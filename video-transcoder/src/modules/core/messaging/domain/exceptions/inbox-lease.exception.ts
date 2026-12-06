export class InboxLeaseLostException extends Error {
  readonly code = 'INBOX_LEASE_LOST';
  constructor(eventId: string, consumer: string) {
    super(`Inbox lease lost for event "${eventId}" on consumer "${consumer}"`);
    this.name = 'InboxLeaseLostException';
  }
}
