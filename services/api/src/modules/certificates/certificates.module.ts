import { Module } from '@nestjs/common';
import { AdminCertificatesController, CertificateVerificationController, StudentCertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

@Module({
  controllers: [StudentCertificatesController, CertificateVerificationController, AdminCertificatesController],
  providers: [CertificatesService],
})
export class CertificatesModule {}
