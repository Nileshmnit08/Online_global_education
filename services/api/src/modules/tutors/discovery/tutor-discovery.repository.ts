import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  ITutorDiscoveryRepository,
  PublicProfileStatus,
  TutorFavouriteRecord,
  TutorPublicProfileSettingRecord,
  TutorPublicationReviewRecord,
} from './tutor-discovery.interfaces';

@Injectable()
export class TutorDiscoveryRepository implements ITutorDiscoveryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async getPublicSettings(tutorId: string): Promise<TutorPublicProfileSettingRecord | null> {
    const row = await this.prisma.tutorPublicProfileSetting.findUnique({ where: { tutorId } });
    return row ? this.mapSetting(row) : null;
  }

  async findPublicSettingsBySlug(slug: string): Promise<TutorPublicProfileSettingRecord | null> {
    const row = await this.prisma.tutorPublicProfileSetting.findUnique({
      where: { seoSlug: slug },
    });
    return row ? this.mapSetting(row) : null;
  }

  async listPublicSettings(filter?: {
    publicationStatus?: PublicProfileStatus;
  }): Promise<TutorPublicProfileSettingRecord[]> {
    const rows = await this.prisma.tutorPublicProfileSetting.findMany({
      where: {
        ...(filter?.publicationStatus ? { publicationStatus: filter.publicationStatus } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.mapSetting(r));
  }

  async upsertPublicSettings(
    tutorId: string,
    data: Partial<
      Omit<TutorPublicProfileSettingRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorPublicProfileSettingRecord> {
    const row = await this.prisma.tutorPublicProfileSetting.upsert({
      where: { tutorId },
      create: { tutorId, ...data },
      update: data,
    });
    return this.mapSetting(row);
  }

  async createPublicationReview(
    data: Omit<
      TutorPublicationReviewRecord,
      'id' | 'reviewedBy' | 'reviewNotes' | 'rejectionReason' | 'submittedAt' | 'reviewedAt' | 'createdAt'
    >,
  ): Promise<TutorPublicationReviewRecord> {
    return this.prisma.tutorPublicationReview.create({ data });
  }

  async listPublicationReviews(tutorId: string): Promise<TutorPublicationReviewRecord[]> {
    return this.prisma.tutorPublicationReview.findMany({
      where: { tutorId },
      orderBy: { submittedAt: 'desc' },
    });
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
    const latest = await this.prisma.tutorPublicationReview.findFirst({
      where: { tutorId },
      orderBy: { submittedAt: 'desc' },
    });
    if (latest) {
      await this.prisma.tutorPublicationReview.update({
        where: { id: latest.id },
        data,
      });
    }
  }

  async listFavourites(studentId: string): Promise<TutorFavouriteRecord[]> {
    return this.prisma.tutorFavourite.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addFavourite(studentId: string, tutorId: string): Promise<TutorFavouriteRecord> {
    return this.prisma.tutorFavourite.upsert({
      where: { studentId_tutorId: { studentId, tutorId } },
      create: { studentId, tutorId },
      update: {},
    });
  }

  async removeFavourite(studentId: string, tutorId: string): Promise<void> {
    await this.prisma.tutorFavourite.deleteMany({ where: { studentId, tutorId } });
  }

  async recordSearchEvent(data: {
    userId: string | null;
    searchQuery: string | null;
    selectedFilters: Record<string, unknown>;
    resultCount: number;
  }): Promise<void> {
    await this.prisma.tutorSearchEvent.create({
      data: {
        userId: data.userId,
        searchQuery: data.searchQuery,
        selectedFilters: data.selectedFilters as Prisma.InputJsonValue,
        resultCount: data.resultCount,
      },
    });
  }

  private mapSetting(row: {
    id: string;
    tutorId: string;
    publicationStatus: string;
    publicDisplayName: string | null;
    publicBiography: string | null;
    showCountry: boolean;
    showCity: boolean;
    showQualifications: boolean;
    showExperience: boolean;
    showContactInformation: boolean;
    seoSlug: string | null;
    publishedAt: Date | null;
    unpublishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): TutorPublicProfileSettingRecord {
    return {
      ...row,
      publicationStatus: row.publicationStatus as PublicProfileStatus,
    };
  }
}
