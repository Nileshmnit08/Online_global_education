import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { IdentityModule } from '../identity.module';
import { VerificationModule } from '../verification/verification.module';
import { PASSWORD_RECOVERY_REPOSITORY } from './interfaces/password-recovery.interfaces';
import { PasswordPolicyService } from './password-policy.service';
import { PasswordRecoveryController } from './password-recovery.controller';
import { PasswordRecoveryPolicy } from './password-recovery.policy';
import { PasswordRecoveryRepository } from './password-recovery.repository';
import { PasswordRecoveryService } from './password-recovery.service';

@Module({
  imports: [
    ConfigModule,
    forwardRef(() => IdentityModule),
    forwardRef(() => VerificationModule),
  ],
  controllers: [PasswordRecoveryController],
  providers: [
    PrismaService,
    PasswordRecoveryPolicy,
    PasswordPolicyService,
    PasswordRecoveryService,
    {
      provide: PASSWORD_RECOVERY_REPOSITORY,
      useClass: PasswordRecoveryRepository,
    },
  ],
  exports: [PasswordRecoveryService, PasswordPolicyService],
})
export class PasswordRecoveryModule {}
