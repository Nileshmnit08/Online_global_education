import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MockEmailAdapter } from '../../../integrations/email/adapters/mock-email.adapter';
import { SmtpEmailAdapter } from '../../../integrations/email/adapters/smtp-email.adapter';
import { UnconfiguredEmailAdapter } from '../../../integrations/email/adapters/unconfigured-email.adapter';
import { EMAIL_PROVIDER } from '../../../integrations/email/email-provider.interface';
import { EmailService } from '../../../integrations/email/email.service';
import { MockSmsAdapter } from '../../../integrations/sms/adapters/mock-sms.adapter';
import { SMS_PROVIDER } from '../../../integrations/sms/sms-provider.interface';
import { SmsService } from '../../../integrations/sms/sms.service';
import { IdentityModule } from '../identity.module';
import { VERIFICATION_REPOSITORY } from './interfaces/verification.interfaces';
import { VerificationController } from './verification.controller';
import { VerificationPolicy } from './verification.policy';
import { VerificationRepository } from './verification.repository';
import { VerificationService } from './verification.service';

@Module({
  imports: [ConfigModule, forwardRef(() => IdentityModule)],
  controllers: [VerificationController],
  providers: [
    VerificationPolicy,
    VerificationService,
    EmailService,
    SmsService,
    MockEmailAdapter,
    SmtpEmailAdapter,
    UnconfiguredEmailAdapter,
    MockSmsAdapter,
    {
      provide: EMAIL_PROVIDER,
      inject: [ConfigService, MockEmailAdapter, SmtpEmailAdapter, UnconfiguredEmailAdapter],
      useFactory: (
        config: ConfigService,
        mockAdapter: MockEmailAdapter,
        smtpAdapter: SmtpEmailAdapter,
        unconfiguredAdapter: UnconfiguredEmailAdapter,
      ) => {
        const provider = config.get<string>('EMAIL_PROVIDER', 'mock').toLowerCase();
        const isProd = config.get<string>('NODE_ENV', 'development') === 'production';
        if (provider === 'smtp' && config.get<string>('SMTP_HOST', '').trim()) {
          return smtpAdapter;
        }
        if (provider === 'mock' && !isProd) {
          return mockAdapter;
        }
        return unconfiguredAdapter;
      },
    },
    { provide: SMS_PROVIDER, useExisting: MockSmsAdapter },
    { provide: VERIFICATION_REPOSITORY, useClass: VerificationRepository },
  ],
  exports: [VerificationService, EmailService, SmsService],
})
export class VerificationModule {}
