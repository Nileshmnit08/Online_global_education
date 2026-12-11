import { randomUUID } from 'crypto';
import {
  ITutorServicesRepository,
  TutorServiceCapacityRecord,
  TutorServiceDurationRecord,
  TutorServiceLanguageRecord,
  TutorServicePackageRecord,
  TutorServicePolicyRecord,
  TutorServicePricingRecord,
  TutorServiceRecord,
  TutorServiceReviewRecord,
} from '../tutor-services.interfaces';

export class InMemoryTutorServicesRepository implements ITutorServicesRepository {
  private readonly services = new Map<string, TutorServiceRecord>();
  private readonly durations = new Map<string, TutorServiceDurationRecord[]>();
  private readonly languages = new Map<string, TutorServiceLanguageRecord[]>();
  private readonly capacities = new Map<string, TutorServiceCapacityRecord>();
  private readonly pricing = new Map<string, TutorServicePricingRecord[]>();
  private readonly packages = new Map<string, TutorServicePackageRecord[]>();
  private readonly policies = new Map<string, TutorServicePolicyRecord>();
  private readonly reviews = new Map<string, TutorServiceReviewRecord[]>();

  async listServicesByTutor(tutorId: string): Promise<TutorServiceRecord[]> {
    return Array.from(this.services.values()).filter(
      (s) => s.tutorId === tutorId && s.serviceStatus !== 'ARCHIVED',
    );
  }

  async listAllServices(filter?: {
    publicationStatus?: TutorServiceRecord['publicationStatus'];
  }): Promise<TutorServiceRecord[]> {
    return Array.from(this.services.values()).filter(
      (s) => !filter?.publicationStatus || s.publicationStatus === filter.publicationStatus,
    );
  }

  async findServiceById(id: string): Promise<TutorServiceRecord | null> {
    return this.services.get(id) ?? null;
  }

  async createService(
    data: Omit<TutorServiceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServiceRecord> {
    const now = new Date();
    const record: TutorServiceRecord = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.services.set(record.id, record);
    return record;
  }

  async updateService(
    id: string,
    data: Partial<Omit<TutorServiceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorServiceRecord> {
    const existing = this.services.get(id)!;
    const updated: TutorServiceRecord = { ...existing, ...data, updatedAt: new Date() };
    this.services.set(id, updated);
    return updated;
  }

  async listDurations(serviceId: string): Promise<TutorServiceDurationRecord[]> {
    return this.durations.get(serviceId) ?? [];
  }

  async replaceDurations(
    serviceId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorServiceDurationRecord[]> {
    const now = new Date();
    const records: TutorServiceDurationRecord[] = durations.map((d) => ({
      id: randomUUID(),
      serviceId,
      durationMinutes: d.durationMinutes,
      isEnabled: d.isEnabled,
      createdAt: now,
    }));
    this.durations.set(serviceId, records);
    return records;
  }

  async listLanguages(serviceId: string): Promise<TutorServiceLanguageRecord[]> {
    return this.languages.get(serviceId) ?? [];
  }

  async replaceLanguages(
    serviceId: string,
    languageCodes: string[],
  ): Promise<TutorServiceLanguageRecord[]> {
    const now = new Date();
    const records: TutorServiceLanguageRecord[] = languageCodes.map((code) => ({
      id: randomUUID(),
      serviceId,
      languageCode: code,
      createdAt: now,
    }));
    this.languages.set(serviceId, records);
    return records;
  }

  async getCapacity(serviceId: string): Promise<TutorServiceCapacityRecord | null> {
    return this.capacities.get(serviceId) ?? null;
  }

  async upsertCapacity(
    serviceId: string,
    data: { minimumStudents: number; maximumStudents: number; recommendedStudents: number | null },
  ): Promise<TutorServiceCapacityRecord> {
    const existing = this.capacities.get(serviceId);
    const now = new Date();
    const record: TutorServiceCapacityRecord = {
      id: existing?.id ?? randomUUID(),
      serviceId,
      ...data,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.capacities.set(serviceId, record);
    return record;
  }

  async listPricingVersions(serviceId: string): Promise<TutorServicePricingRecord[]> {
    return [...(this.pricing.get(serviceId) ?? [])].sort(
      (a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime(),
    );
  }

  async createPricingVersion(
    data: Omit<TutorServicePricingRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePricingRecord> {
    const now = new Date();
    const record: TutorServicePricingRecord = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    const list = this.pricing.get(data.serviceId) ?? [];
    list.push(record);
    this.pricing.set(data.serviceId, list);
    return record;
  }

  async supersedeActivePricing(serviceId: string): Promise<void> {
    const list = this.pricing.get(serviceId) ?? [];
    const now = new Date();
    for (const item of list) {
      if (item.pricingStatus === 'ACTIVE') {
        item.pricingStatus = 'SUPERSEDED';
        item.effectiveUntil = now;
      }
    }
  }

  async listPackages(serviceId: string): Promise<TutorServicePackageRecord[]> {
    return this.packages.get(serviceId) ?? [];
  }

  async createPackage(
    data: Omit<TutorServicePackageRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePackageRecord> {
    const now = new Date();
    const record: TutorServicePackageRecord = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    const list = this.packages.get(data.serviceId) ?? [];
    list.push(record);
    this.packages.set(data.serviceId, list);
    return record;
  }

  async getPolicy(serviceId: string): Promise<TutorServicePolicyRecord | null> {
    return this.policies.get(serviceId) ?? null;
  }

  async upsertPolicy(
    serviceId: string,
    data: { cancellationPolicyCode: string; reschedulingPolicyCode: string; noShowPolicyCode: string },
  ): Promise<TutorServicePolicyRecord> {
    const existing = this.policies.get(serviceId);
    const now = new Date();
    const record: TutorServicePolicyRecord = {
      id: existing?.id ?? randomUUID(),
      serviceId,
      ...data,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.policies.set(serviceId, record);
    return record;
  }

  async listReviews(serviceId: string): Promise<TutorServiceReviewRecord[]> {
    return this.reviews.get(serviceId) ?? [];
  }

  async createReview(
    data: Omit<TutorServiceReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorServiceReviewRecord> {
    const now = new Date();
    const record: TutorServiceReviewRecord = {
      ...data,
      id: randomUUID(),
      reviewedAt: now,
      createdAt: now,
    };
    const list = this.reviews.get(data.serviceId) ?? [];
    list.push(record);
    this.reviews.set(data.serviceId, list);
    return record;
  }
}
