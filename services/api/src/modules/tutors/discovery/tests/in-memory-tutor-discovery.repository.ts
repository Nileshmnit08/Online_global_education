import { randomUUID } from 'crypto';
import {
  ITutorDiscoveryRepository,
  PublicProfileStatus,
  TutorFavouriteRecord,
  TutorPublicProfileSettingRecord,
  TutorPublicationReviewRecord,
} from '../tutor-discovery.interfaces';

export class InMemoryTutorDiscoveryRepository implements ITutorDiscoveryRepository {
  private readonly settings = new Map<string, TutorPublicProfileSettingRecord>();
  private readonly reviews: TutorPublicationReviewRecord[] = [];
  private readonly favourites = new Map<string, TutorFavouriteRecord>();
  readonly searchEvents: Array<{ searchQuery: string | null; resultCount: number }> = [];

  async getPublicSettings(tutorId: string): Promise<TutorPublicProfileSettingRecord | null> {
    return this.settings.get(tutorId) ?? null;
  }

  async findPublicSettingsBySlug(slug: string): Promise<TutorPublicProfileSettingRecord | null> {
    return Array.from(this.settings.values()).find((s) => s.seoSlug === slug) ?? null;
  }

  async listPublicSettings(filter?: {
    publicationStatus?: PublicProfileStatus;
  }): Promise<TutorPublicProfileSettingRecord[]> {
    return Array.from(this.settings.values()).filter(
      (s) => !filter?.publicationStatus || s.publicationStatus === filter.publicationStatus,
    );
  }

  async upsertPublicSettings(
    tutorId: string,
    data: Partial<
      Omit<TutorPublicProfileSettingRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorPublicProfileSettingRecord> {
    const existing = this.settings.get(tutorId);
    const now = new Date();
    const record: TutorPublicProfileSettingRecord = {
      id: existing?.id ?? randomUUID(),
      tutorId,
      publicationStatus: data.publicationStatus ?? existing?.publicationStatus ?? 'DRAFT',
      publicDisplayName: data.publicDisplayName ?? existing?.publicDisplayName ?? null,
      publicBiography: data.publicBiography ?? existing?.publicBiography ?? null,
      showCountry: data.showCountry ?? existing?.showCountry ?? true,
      showCity: data.showCity ?? existing?.showCity ?? false,
      showQualifications: data.showQualifications ?? existing?.showQualifications ?? true,
      showExperience: data.showExperience ?? existing?.showExperience ?? true,
      showContactInformation:
        data.showContactInformation ?? existing?.showContactInformation ?? false,
      seoSlug: data.seoSlug ?? existing?.seoSlug ?? null,
      publishedAt: data.publishedAt ?? existing?.publishedAt ?? null,
      unpublishedAt: data.unpublishedAt ?? existing?.unpublishedAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.settings.set(tutorId, record);
    return record;
  }

  async createPublicationReview(
    data: Omit<
      TutorPublicationReviewRecord,
      'id' | 'reviewedBy' | 'reviewNotes' | 'rejectionReason' | 'submittedAt' | 'reviewedAt' | 'createdAt'
    >,
  ): Promise<TutorPublicationReviewRecord> {
    const now = new Date();
    const record: TutorPublicationReviewRecord = {
      ...data,
      id: randomUUID(),
      reviewedBy: null,
      reviewNotes: null,
      rejectionReason: null,
      submittedAt: now,
      reviewedAt: null,
      createdAt: now,
    };
    this.reviews.push(record);
    return record;
  }

  async listPublicationReviews(tutorId: string): Promise<TutorPublicationReviewRecord[]> {
    return this.reviews
      .filter((r) => r.tutorId === tutorId)
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  }

  async updateLatestPublicationReview(
    tutorId: string,
    data: Partial<
      Pick<
        TutorPublicationReviewRecord,
        'reviewedBy' | 'reviewStatus' | 'reviewNotes' | 'rejectionReason' | 'reviewedAt'
      >
    >,
  ): Promise<void> {
    const latest = (await this.listPublicationReviews(tutorId))[0];
    if (latest) {
      Object.assign(latest, data);
    }
  }

  async listFavourites(studentId: string): Promise<TutorFavouriteRecord[]> {
    return Array.from(this.favourites.values()).filter((f) => f.studentId === studentId);
  }

  async addFavourite(studentId: string, tutorId: string): Promise<TutorFavouriteRecord> {
    const key = `${studentId}:${tutorId}`;
    const existing = this.favourites.get(key);
    if (existing) return existing;
    const record: TutorFavouriteRecord = {
      id: randomUUID(),
      studentId,
      tutorId,
      createdAt: new Date(),
    };
    this.favourites.set(key, record);
    return record;
  }

  async removeFavourite(studentId: string, tutorId: string): Promise<void> {
    this.favourites.delete(`${studentId}:${tutorId}`);
  }

  async recordSearchEvent(data: {
    userId: string | null;
    searchQuery: string | null;
    selectedFilters: Record<string, unknown>;
    resultCount: number;
  }): Promise<void> {
    this.searchEvents.push({ searchQuery: data.searchQuery, resultCount: data.resultCount });
  }
}
