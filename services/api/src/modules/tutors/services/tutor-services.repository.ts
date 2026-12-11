import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import {
  ITutorServicesRepository,
  PricingModel,
  TeachingFormat,
  TutorServiceCapacityRecord,
  TutorServiceDurationRecord,
  TutorServiceLanguageRecord,
  TutorServicePackageRecord,
  TutorServicePolicyRecord,
  TutorServicePricingRecord,
  TutorServiceRecord,
  TutorServiceReviewRecord,
  TutorServiceType,
} from './tutor-services.interfaces';

@Injectable()
export class TutorServicesRepository implements ITutorServicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listServicesByTutor(tutorId: string): Promise<TutorServiceRecord[]> {
    const rows = await this.prisma.tutorService.findMany({
      where: { tutorId, serviceStatus: { not: 'ARCHIVED' } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapService(r));
  }

  async listAllServices(filter?: {
    publicationStatus?: TutorServiceRecord['publicationStatus'];
  }): Promise<TutorServiceRecord[]> {
    const rows = await this.prisma.tutorService.findMany({
      where: {
        ...(filter?.publicationStatus ? { publicationStatus: filter.publicationStatus } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.mapService(r));
  }

  async findServiceById(id: string): Promise<TutorServiceRecord | null> {
    const row = await this.prisma.tutorService.findUnique({ where: { id } });
    return row ? this.mapService(row) : null;
  }

  async createService(
    data: Omit<TutorServiceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServiceRecord> {
    const row = await this.prisma.tutorService.create({ data });
    return this.mapService(row);
  }

  async updateService(
    id: string,
    data: Partial<Omit<TutorServiceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorServiceRecord> {
    const row = await this.prisma.tutorService.update({ where: { id }, data });
    return this.mapService(row);
  }

  async listDurations(serviceId: string): Promise<TutorServiceDurationRecord[]> {
    return this.prisma.tutorServiceDuration.findMany({
      where: { serviceId },
      orderBy: { durationMinutes: 'asc' },
    });
  }

  async replaceDurations(
    serviceId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorServiceDurationRecord[]> {
    await this.prisma.tutorServiceDuration.deleteMany({ where: { serviceId } });
    for (const d of durations) {
      await this.prisma.tutorServiceDuration.create({
        data: { serviceId, durationMinutes: d.durationMinutes, isEnabled: d.isEnabled },
      });
    }
    return this.listDurations(serviceId);
  }

  async listLanguages(serviceId: string): Promise<TutorServiceLanguageRecord[]> {
    return this.prisma.tutorServiceLanguage.findMany({ where: { serviceId } });
  }

  async replaceLanguages(
    serviceId: string,
    languageCodes: string[],
  ): Promise<TutorServiceLanguageRecord[]> {
    await this.prisma.tutorServiceLanguage.deleteMany({ where: { serviceId } });
    for (const code of languageCodes) {
      await this.prisma.tutorServiceLanguage.create({
        data: { serviceId, languageCode: code },
      });
    }
    return this.listLanguages(serviceId);
  }

  async getCapacity(serviceId: string): Promise<TutorServiceCapacityRecord | null> {
    return this.prisma.tutorServiceCapacity.findUnique({ where: { serviceId } });
  }

  async upsertCapacity(
    serviceId: string,
    data: { minimumStudents: number; maximumStudents: number; recommendedStudents: number | null },
  ): Promise<TutorServiceCapacityRecord> {
    return this.prisma.tutorServiceCapacity.upsert({
      where: { serviceId },
      create: { serviceId, ...data },
      update: data,
    });
  }

  async listPricingVersions(serviceId: string): Promise<TutorServicePricingRecord[]> {
    const rows = await this.prisma.tutorServicePricing.findMany({
      where: { serviceId },
      orderBy: { effectiveFrom: 'desc' },
    });
    return rows.map((r) => this.mapPricing(r));
  }

  async createPricingVersion(
    data: Omit<TutorServicePricingRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePricingRecord> {
    const row = await this.prisma.tutorServicePricing.create({
      data: {
        serviceId: data.serviceId,
        pricingModel: data.pricingModel,
        amountMinor: BigInt(data.amountMinor),
        currencyCode: data.currencyCode,
        pricePerStudentMinor:
          data.pricePerStudentMinor !== null ? BigInt(data.pricePerStudentMinor) : null,
        effectiveFrom: data.effectiveFrom,
        effectiveUntil: data.effectiveUntil,
        pricingStatus: data.pricingStatus,
      },
    });
    return this.mapPricing(row);
  }

  async supersedeActivePricing(serviceId: string): Promise<void> {
    await this.prisma.tutorServicePricing.updateMany({
      where: { serviceId, pricingStatus: 'ACTIVE' },
      data: { pricingStatus: 'SUPERSEDED', effectiveUntil: new Date() },
    });
  }

  async listPackages(serviceId: string): Promise<TutorServicePackageRecord[]> {
    const rows = await this.prisma.tutorServicePackage.findMany({ where: { serviceId } });
    return rows.map((r) => ({
      ...r,
      packagePriceMinor: Number(r.packagePriceMinor),
      packageStatus: r.packageStatus as 'ACTIVE' | 'INACTIVE',
    }));
  }

  async createPackage(
    data: Omit<TutorServicePackageRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePackageRecord> {
    const row = await this.prisma.tutorServicePackage.create({
      data: {
        ...data,
        packagePriceMinor: BigInt(data.packagePriceMinor),
      },
    });
    return {
      ...row,
      packagePriceMinor: Number(row.packagePriceMinor),
      packageStatus: row.packageStatus as 'ACTIVE' | 'INACTIVE',
    };
  }

  async getPolicy(serviceId: string): Promise<TutorServicePolicyRecord | null> {
    return this.prisma.tutorServicePolicy.findUnique({ where: { serviceId } });
  }

  async upsertPolicy(
    serviceId: string,
    data: { cancellationPolicyCode: string; reschedulingPolicyCode: string; noShowPolicyCode: string },
  ): Promise<TutorServicePolicyRecord> {
    return this.prisma.tutorServicePolicy.upsert({
      where: { serviceId },
      create: { serviceId, ...data },
      update: data,
    });
  }

  async listReviews(serviceId: string): Promise<TutorServiceReviewRecord[]> {
    return this.prisma.tutorServiceReview.findMany({
      where: { serviceId },
      orderBy: { reviewedAt: 'desc' },
    });
  }

  async createReview(
    data: Omit<TutorServiceReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorServiceReviewRecord> {
    return this.prisma.tutorServiceReview.create({ data });
  }

  private mapService(row: {
    id: string;
    tutorId: string;
    serviceTitle: string;
    serviceDescription: string | null;
    serviceType: string;
    teachingFormat: string;
    academicPathwayId: string;
    subjectId: string;
    courseId: string | null;
    educationLevelId: string | null;
    serviceStatus: string;
    publicationStatus: string;
    createdAt: Date;
    updatedAt: Date;
  }): TutorServiceRecord {
    return {
      ...row,
      serviceType: row.serviceType as TutorServiceType,
      teachingFormat: row.teachingFormat as TeachingFormat,
      serviceStatus: row.serviceStatus as TutorServiceRecord['serviceStatus'],
      publicationStatus: row.publicationStatus as TutorServiceRecord['publicationStatus'],
    };
  }

  private mapPricing(row: {
    id: string;
    serviceId: string;
    pricingModel: string;
    amountMinor: bigint;
    currencyCode: string;
    pricePerStudentMinor: bigint | null;
    effectiveFrom: Date;
    effectiveUntil: Date | null;
    pricingStatus: string;
    createdAt: Date;
    updatedAt: Date;
  }): TutorServicePricingRecord {
    return {
      ...row,
      pricingModel: row.pricingModel as PricingModel,
      amountMinor: Number(row.amountMinor),
      pricePerStudentMinor:
        row.pricePerStudentMinor !== null ? Number(row.pricePerStudentMinor) : null,
      pricingStatus: row.pricingStatus as TutorServicePricingRecord['pricingStatus'],
    };
  }
}
