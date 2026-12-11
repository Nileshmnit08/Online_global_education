import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { CreateServicePricingDto } from './tutor-services.dto';
import {
  ITutorServicesRepository,
  SUPPORTED_CURRENCIES,
  TUTOR_SERVICES_REPOSITORY,
  TutorServicePricingRecord,
} from './tutor-services.interfaces';

@Injectable()
export class TutorServicePricingService {
  constructor(
    @Inject(TUTOR_SERVICES_REPOSITORY) private readonly repo: ITutorServicesRepository,
  ) {}

  async getServicePricing(serviceId: string) {
    const versions = await this.repo.listPricingVersions(serviceId);
    const active = this.resolveEffectivePricing(versions, new Date());
    return { activePricing: active, history: versions };
  }

  async createPricingVersion(serviceId: string, dto: CreateServicePricingDto) {
    if (!SUPPORTED_CURRENCIES.includes(dto.currencyCode as (typeof SUPPORTED_CURRENCIES)[number])) {
      throw new BadRequestException(`Unsupported currencyCode: ${dto.currencyCode}`);
    }
    if (!Number.isInteger(dto.amountMinor) || dto.amountMinor <= 0) {
      throw new BadRequestException('amountMinor must be a positive integer in minor units');
    }
    if (dto.pricingModel === 'PER_STUDENT' && !dto.pricePerStudentMinor) {
      throw new BadRequestException('pricePerStudentMinor is required for PER_STUDENT pricing');
    }

    const effectiveFrom = dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date();
    const effectiveUntil = dto.effectiveUntil ? new Date(dto.effectiveUntil) : null;
    if (effectiveUntil && effectiveUntil.getTime() <= effectiveFrom.getTime()) {
      throw new BadRequestException('effectiveUntil must be after effectiveFrom');
    }

    await this.repo.supersedeActivePricing(serviceId);
    return this.repo.createPricingVersion({
      serviceId,
      pricingModel: dto.pricingModel,
      amountMinor: dto.amountMinor,
      currencyCode: dto.currencyCode,
      pricePerStudentMinor: dto.pricePerStudentMinor ?? null,
      effectiveFrom,
      effectiveUntil,
      pricingStatus: 'ACTIVE',
    });
  }

  resolveEffectivePricing(
    versions: TutorServicePricingRecord[],
    atDate: Date,
  ): TutorServicePricingRecord | null {
    const ts = atDate.getTime();
    return (
      versions.find(
        (v) =>
          v.pricingStatus === 'ACTIVE' &&
          v.effectiveFrom.getTime() <= ts &&
          (!v.effectiveUntil || v.effectiveUntil.getTime() >= ts),
      ) ?? null
    );
  }

  calculateGroupTotalMinor(pricing: TutorServicePricingRecord, studentCount: number): number {
    if (!Number.isInteger(studentCount) || studentCount < 1) {
      throw new BadRequestException('studentCount must be a positive integer');
    }
    if (pricing.pricingModel === 'PER_STUDENT') {
      const unit = pricing.pricePerStudentMinor ?? pricing.amountMinor;
      return unit * studentCount;
    }
    return pricing.amountMinor;
  }
}
