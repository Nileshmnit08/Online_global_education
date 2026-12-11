import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { MockEmailAdapter } from '../../../integrations/email/adapters/mock-email.adapter';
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
    PrismaService,
    VerificationPolicy,
    VerificationService,
    EmailService,
    SmsService,
    MockEmailAdapter,
    MockSmsAdapter,
    { provide: EMAIL_PROVIDER, useExisting: MockEmailAdapter },
    { provide: SMS_PROVIDER, useExisting: MockSmsAdapter },
    { provide: VERIFICATION_REPOSITORY, useClass: VerificationRepository },
  ],
  exports: [VerificationService, EmailService, SmsService],
})
export class VerificationModule {}
