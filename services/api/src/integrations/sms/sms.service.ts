import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SMS_PROVIDER,
  SmsProviderInterface,
  SmsSendResult,
} from './sms-provider.interface';

@Injectable()
export class SmsService {
  private readonly platformName: string;

  constructor(
    @Inject(SMS_PROVIDER) private readonly provider: SmsProviderInterface,
    configService: ConfigService,
  ) {
    this.platformName = configService.get<string>(
      'PLATFORM_NAME',
      'Global Education Platform',
    );
  }

  async sendOtpSms(
    to: string,
    otp: string,
    expiryMinutes: number,
  ): Promise<SmsSendResult> {
    return this.provider.sendSms({
      to,
      message: `Your ${this.platformName} verification code is ${otp}. Valid for ${expiryMinutes} minutes. Do not share this code.`,
    });
  }
}
