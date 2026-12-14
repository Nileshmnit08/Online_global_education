import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PasswordRecoveryModule } from '../identity/password-recovery/password-recovery.module';
import { UsersModule } from '../users/users.module';
import { AccountAdminController } from './account-admin.controller';
import { AccountAdminService } from './account-admin.service';

@Module({
  imports: [AuthorizationModule, PasswordRecoveryModule, UsersModule],
  controllers: [AccountAdminController],
  providers: [AccountAdminService],
})
export class AccountAdminModule {}
