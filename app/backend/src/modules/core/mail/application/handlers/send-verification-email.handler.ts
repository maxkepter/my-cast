import { Inject, Injectable } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler';
import { UserRegisteredEvent } from '../../../../features/auth/domain/events/user-registered.event';
import { MAIL_SERVICE, MailService } from '../interface/mail-service.interface';

@Injectable()
export class SendVerificationEmailHandler extends EventHandler<UserRegisteredEvent> {
  constructor(
    @Inject(MAIL_SERVICE)
    private readonly mailService: MailService,
  ) {
    super(SendVerificationEmailHandler.name);
  }

  async handle(event: UserRegisteredEvent): Promise<void> {
    const expiresInMinutes = Math.max(
      1,
      Math.round(event.expiresInSeconds / 60),
    );

    try {
      await this.mailService.sendMail({
        to: event.email,
        subject: 'Xác thực tài khoản - Mã OTP',
        template: 'verification',
        context: {
          name: event.displayName || event.email,
          code: event.code,
          expiresInMinutes,
        },
      });
      this.logger.log(`Verification email sent to ${event.email}`);
    } catch (error) {
      this.logger.error(
        `Failed to send verification email to ${event.email}`,
        error instanceof Error ? error.stack : error,
      );
      throw error;
    }
  }
}
