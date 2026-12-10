import { Inject, Injectable } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler';
import { UserCreatedEvent } from '../../../../features/user/domain/events/user-created.event';
import { MAIL_SERVICE, MailService } from '../interface/mail-service.interface';

@Injectable()
export class SendWelcomeEmailHandler extends EventHandler<UserCreatedEvent> {
  constructor(
    @Inject(MAIL_SERVICE)
    private readonly mailService: MailService,
  ) {
    super(SendWelcomeEmailHandler.name);
  }

  async handle(event: UserCreatedEvent): Promise<void> {
    try {
      await this.mailService.sendMail({
        to: event.email,
        subject: 'Chào mừng gia nhập hệ thống!',
        template: 'welcome',
        context: {
          name: event.displayName || event.email,
          message: 'Chào mừng bạn tham gia hệ thống!',
        },
      });
      this.logger.log(`Welcome email sent to ${event.email}`);
    } catch (error) {
      this.logger.error(
        `Failed to send welcome email to ${event.email}`,
        error instanceof Error ? error.stack : error,
      );
      throw error;
    }
  }
}
