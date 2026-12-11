import { forwardRef, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { PrismaService } from '../../database/prisma.service';
import { IdentityController } from './identity.controller';
import { IdentityRepository } from './identity.repository';
import { IdentityService } from './identity.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { IDENTITY_REPOSITORY } from './interfaces/identity.interfaces';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PasswordRecoveryModule } from './password-recovery/password-recovery.module';
import { VerificationModule } from './verification/verification.module';

@Module({
  imports: [
    ConfigModule,
    PassportModule,
    JwtModule.register({}),
    forwardRef(() => VerificationModule),
    forwardRef(() => PasswordRecoveryModule),
  ],
  controllers: [IdentityController],
  providers: [
    PrismaService,
    IdentityService,
    JwtStrategy,
    JwtAuthGuard,
    RolesGuard,
    {
      provide: IDENTITY_REPOSITORY,
      useClass: IdentityRepository,
    },
  ],
  exports: [IdentityService, JwtAuthGuard, RolesGuard, IDENTITY_REPOSITORY],
})
export class IdentityModule {}
