import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { MockStorageAdapter } from '../../integrations/storage/mock-storage.adapter';
import { STORAGE_PROVIDER } from '../../integrations/storage/storage-provider.interface';
import { AuthorizationModule } from '../authorization/authorization.module';
import { IdentityModule } from '../identity/identity.module';
import { AdminUsersController } from './admin-users.controller';
import { USERS_REPOSITORY } from './interfaces/users.interfaces';
import { ProfileCompletionService } from './profile-completion.service';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [ConfigModule, IdentityModule, AuthorizationModule],
  controllers: [UsersController, AdminUsersController],
  providers: [
    PrismaService,
    ProfileCompletionService,
    UsersService,
    MockStorageAdapter,
    { provide: STORAGE_PROVIDER, useExisting: MockStorageAdapter },
    { provide: USERS_REPOSITORY, useClass: UsersRepository },
  ],
  exports: [UsersService, ProfileCompletionService, USERS_REPOSITORY],
})
export class UsersModule {}
