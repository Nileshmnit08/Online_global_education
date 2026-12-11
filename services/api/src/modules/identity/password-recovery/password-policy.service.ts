import { BadRequestException, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PasswordRecoveryPolicy } from './password-recovery.policy';

const COMMON_PASSWORDS = new Set([
  'password1234',
  '123456789012',
  'qwertyuiop12',
  'letmein12345',
  'admin1234567',
  'welcome12345',
  'password123456',
  'iloveyou1234',
]);

@Injectable()
export class PasswordPolicyService {
  constructor(private readonly policy: PasswordRecoveryPolicy) {}

  async validateNewPassword(
    newPassword: string,
    currentPasswordHash?: string | null,
  ): Promise<void> {
    if (newPassword.length < this.policy.minPasswordLength) {
      throw new BadRequestException(
        `Password must be at least ${this.policy.minPasswordLength} characters long`,
      );
    }

    if (newPassword.length > this.policy.maxPasswordLength) {
      throw new BadRequestException(
        `Password must not exceed ${this.policy.maxPasswordLength} characters`,
      );
    }

    if (COMMON_PASSWORDS.has(newPassword.toLowerCase().trim())) {
      throw new BadRequestException(
        'This password is too common or compromised; please choose a stronger passphrase',
      );
    }

    if (currentPasswordHash) {
      const isSameAsCurrent = await argon2.verify(currentPasswordHash, newPassword);
      if (isSameAsCurrent) {
        throw new BadRequestException(
          'New password must be different from your current password',
        );
      }
    }
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }
}
