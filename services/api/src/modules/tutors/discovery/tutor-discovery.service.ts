import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TutorAvailabilityService } from '../availability/tutor-availability.service';
import { ITutorsRepository, TUTORS_REPOSITORY } from '../interfaces/tutors.interfaces';
import {
  ITutorServicesRepository,
  TUTOR_SERVICES_REPOSITORY,
} from '../services/tutor-services.interfaces';
import {
  AdminPublicationDecisionDto,
  AdminPublicationQueryDto,
  DiscoverySearchQueryDto,
  UpdatePublicProfileDto,
} from './tutor-discovery.dto';
import {
  ITutorDiscoveryRepository,
  TUTOR_DISCOVERY_REPOSITORY,
  TutorSearchProjection,
} from './tutor-discovery.interfaces';

const SEARCH_INDEX_TTL_MS = 60_000;

@Injectable()
export class TutorDiscoveryService {
  private searchIndexCache: TutorSearchProjection[] | null = null;
  private searchIndexBuiltAt = 0;

  constructor(
    @Inject(TUTOR_DISCOVERY_REPOSITORY) private readonly discoveryRepo: ITutorDiscoveryRepository,
    @Inject(TUTORS_REPOSITORY) private readonly tutorsRepo: ITutorsRepository,
    @Inject(TUTOR_SERVICES_REPOSITORY) private readonly servicesRepo: ITutorServicesRepository,
    private readonly availabilityService: TutorAvailabilityService,
  ) {}

  // --- Tutor Public Profile Management ---

  async getMyPublicProfile(userId: string) {
    const tutor = await this.requireTutorByUser(userId);
    const settings = await this.discoveryRepo.upsertPublicSettings(tutor.id, {});
    return settings;
  }

  async updateMyPublicProfile(userId: string, dto: UpdatePublicProfileDto) {
    const tutor = await this.requireTutorByUser(userId);
    if (dto.seoSlug) {
      const existing = await this.discoveryRepo.findPublicSettingsBySlug(dto.seoSlug);
      if (existing && existing.tutorId !== tutor.id) {
        throw new ConflictException('SEO slug is already in use');
      }
    }
    const updated = await this.discoveryRepo.upsertPublicSettings(tutor.id, {
      ...(dto.publicDisplayName !== undefined ? { publicDisplayName: dto.publicDisplayName } : {}),
      ...(dto.publicBiography !== undefined ? { publicBiography: dto.publicBiography } : {}),
      ...(dto.showCountry !== undefined ? { showCountry: dto.showCountry } : {}),
      ...(dto.showCity !== undefined ? { showCity: dto.showCity } : {}),
      ...(dto.showQualifications !== undefined
        ? { showQualifications: dto.showQualifications }
        : {}),
      ...(dto.showExperience !== undefined ? { showExperience: dto.showExperience } : {}),
      ...(dto.seoSlug !== undefined ? { seoSlug: dto.seoSlug } : {}),
    });
    this.invalidateSearchIndex();
    return updated;
  }

  async submitForPublicationReview(userId: string) {
    const tutor = await this.requireTutorByUser(userId);
    if (tutor.verificationStatus !== 'APPROVED') {
      throw new ForbiddenException('Only verified approved tutors can submit for publication');
    }
    const settings = await this.discoveryRepo.upsertPublicSettings(tutor.id, {
      publicationStatus: 'PENDING_REVIEW',
      seoSlug:
        (await this.discoveryRepo.getPublicSettings(tutor.id))?.seoSlug ??
        `tutor-${tutor.id.slice(0, 8)}`,
    });
    await this.discoveryRepo.createPublicationReview({
      tutorId: tutor.id,
      submittedBy: userId,
      reviewStatus: 'PENDING_REVIEW',
    });
    return settings;
  }

  async publishMyProfile(userId: string) {
    const tutor = await this.requireTutorByUser(userId);
    if (tutor.verificationStatus !== 'APPROVED') {
      throw new ForbiddenException('Only approved tutors can publish profiles');
    }
    const settings = await this.discoveryRepo.getPublicSettings(tutor.id);
    if (
      !settings ||
      !['APPROVED', 'UNPUBLISHED', 'PUBLISHED'].includes(settings.publicationStatus)
    ) {
      throw new ForbiddenException('Profile publication must be approved by an administrator first');
    }
    const updated = await this.discoveryRepo.upsertPublicSettings(tutor.id, {
      publicationStatus: 'PUBLISHED',
      publishedAt: new Date(),
    });
    await this.rebuildSearchIndex();
    return updated;
  }

  async unpublishMyProfile(userId: string) {
    const tutor = await this.requireTutorByUser(userId);
    const updated = await this.discoveryRepo.upsertPublicSettings(tutor.id, {
      publicationStatus: 'UNPUBLISHED',
      unpublishedAt: new Date(),
    });
    await this.rebuildSearchIndex();
    return updated;
  }

  async getMyPublicationStatus(userId: string) {
    const tutor = await this.requireTutorByUser(userId);
    const settings = await this.discoveryRepo.getPublicSettings(tutor.id);
    const reviews = await this.discoveryRepo.listPublicationReviews(tutor.id);
    const latest = reviews[0] ?? null;
    return {
      tutorId: tutor.id,
      verificationStatus: tutor.verificationStatus,
      publicationStatus: settings?.publicationStatus ?? 'DRAFT',
      seoSlug: settings?.seoSlug ?? null,
      rejectionReason: latest?.rejectionReason ?? null,
    };
  }

  // --- Admin Publication Review ---

  async listAdminPublications(query: AdminPublicationQueryDto) {
    return {
      publications: await this.discoveryRepo.listPublicSettings({
        publicationStatus: query.status,
      }),
    };
  }

  async getAdminPublicationDetail(tutorId: string) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    const [settings, reviews, qualifications, expertise, services] = await Promise.all([
      this.discoveryRepo.getPublicSettings(tutorId),
      this.discoveryRepo.listPublicationReviews(tutorId),
      this.tutorsRepo.listQualifications(tutorId),
      this.tutorsRepo.listExpertise(tutorId),
      this.servicesRepo.listServicesByTutor(tutorId),
    ]);
    return { tutor, settings, reviews, qualifications, expertise, services };
  }

  async approvePublication(
    reviewerUserId: string,
    tutorId: string,
    dto: AdminPublicationDecisionDto,
  ) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    if (tutor.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot approve their own publication');
    }
    const updated = await this.discoveryRepo.upsertPublicSettings(tutorId, {
      publicationStatus: 'APPROVED',
    });
    await this.discoveryRepo.updateLatestPublicationReview(tutorId, {
      reviewedBy: reviewerUserId,
      reviewStatus: 'APPROVED',
      reviewNotes: dto.reviewNotes ?? null,
      reviewedAt: new Date(),
    });
    await this.rebuildSearchIndex();
    return updated;
  }

  async rejectPublication(
    reviewerUserId: string,
    tutorId: string,
    dto: AdminPublicationDecisionDto,
  ) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    const updated = await this.discoveryRepo.upsertPublicSettings(tutorId, {
      publicationStatus: 'REJECTED',
    });
    await this.discoveryRepo.updateLatestPublicationReview(tutorId, {
      reviewedBy: reviewerUserId,
      reviewStatus: 'REJECTED',
      reviewNotes: dto.reviewNotes ?? null,
      rejectionReason: dto.rejectionReason ?? 'Public profile requires updates',
      reviewedAt: new Date(),
    });
    await this.rebuildSearchIndex();
    return updated;
  }

  async suspendPublication(
    reviewerUserId: string,
    tutorId: string,
    dto: AdminPublicationDecisionDto,
  ) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    const updated = await this.discoveryRepo.upsertPublicSettings(tutorId, {
      publicationStatus: 'SUSPENDED',
    });
    await this.discoveryRepo.updateLatestPublicationReview(tutorId, {
      reviewedBy: reviewerUserId,
      reviewStatus: 'SUSPENDED',
      reviewNotes: dto.reviewNotes ?? 'Publication suspended',
      reviewedAt: new Date(),
    });
    await this.rebuildSearchIndex();
    return updated;
  }

  // --- Public Discovery, Search & Favourites ---

  async searchTutors(viewerUserId: string | null, query: DiscoverySearchQueryDto) {
    if ((query.minPriceMinor !== undefined || query.maxPriceMinor !== undefined) && !query.currencyCode) {
      throw new BadRequestException('currencyCode is required when filtering by price range');
    }

    const index = await this.getSearchIndex();
    const qLower = query.q?.trim().toLowerCase() ?? null;

    const scored = index
      .map((item) => {
        if (query.pathwayId && !item.pathwayIds.includes(query.pathwayId)) return null;
        if (query.subjectId && !item.subjectIds.includes(query.subjectId)) return null;
        if (query.courseId && !item.courseIds.includes(query.courseId)) return null;
        if (query.educationLevelId && !item.educationLevelIds.includes(query.educationLevelId)) return null;
        if (query.language && !item.languages.includes(query.language)) return null;
        if (query.teachingFormat && !item.teachingFormats.includes(query.teachingFormat)) return null;
        if (query.serviceType && !item.serviceTypes.includes(query.serviceType)) return null;
        if (query.minExperienceYears !== undefined && item.experienceYears < query.minExperienceYears) {
          return null;
        }
        if (query.currencyCode) {
          if (item.currencyCode !== query.currencyCode || item.startingPriceMinor === null) {
            return null;
          }
          if (query.minPriceMinor !== undefined && item.startingPriceMinor < query.minPriceMinor) {
            return null;
          }
          if (query.maxPriceMinor !== undefined && item.startingPriceMinor > query.maxPriceMinor) {
            return null;
          }
        }

        let score = item.experienceYears;
        if (qLower) {
          const haystack = [item.displayName, item.headline ?? '', item.biography ?? '']
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(qLower)) return null;
          if (item.displayName.toLowerCase().includes(qLower)) score += 20;
          score += 10;
        }
        return { item, score };
      })
      .filter((x): x is { item: TutorSearchProjection; score: number } => x !== null)
      .sort((a, b) => b.score - a.score);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const paged = scored.slice((page - 1) * limit, page * limit).map((s) => s.item);

    await this.discoveryRepo.recordSearchEvent({
      userId: viewerUserId,
      searchQuery: query.q ?? null,
      selectedFilters: {
        pathwayId: query.pathwayId,
        subjectId: query.subjectId,
        language: query.language,
        teachingFormat: query.teachingFormat,
      },
      resultCount: scored.length,
    });

    return {
      tutors: paged,
      total: scored.length,
      page,
      limit,
    };
  }

  async getAvailableFilters() {
    const index = await this.getSearchIndex();
    const pathwayIds = new Set<string>();
    const subjectIds = new Set<string>();
    const languages = new Set<string>();
    const teachingFormats = new Set<string>();
    const serviceTypes = new Set<string>();
    const currencies = new Set<string>();

    for (const item of index) {
      item.pathwayIds.forEach((p) => pathwayIds.add(p));
      item.subjectIds.forEach((s) => subjectIds.add(s));
      item.languages.forEach((l) => languages.add(l));
      item.teachingFormats.forEach((f) => teachingFormats.add(f));
      item.serviceTypes.forEach((t) => serviceTypes.add(t));
      if (item.currencyCode) currencies.add(item.currencyCode);
    }

    return {
      pathwayIds: Array.from(pathwayIds),
      subjectIds: Array.from(subjectIds),
      languages: Array.from(languages),
      teachingFormats: Array.from(teachingFormats),
      serviceTypes: Array.from(serviceTypes),
      currencies: Array.from(currencies),
    };
  }

  async getPublicProfileBySlug(slug: string) {
    // A profile without its own web address is listed under the tutor's ID.
    const settings =
      (await this.discoveryRepo.findPublicSettingsBySlug(slug)) ??
      (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(slug) ? await this.discoveryRepo.getPublicSettings(slug) : null);
    if (!settings || settings.publicationStatus !== 'PUBLISHED') {
      throw new NotFoundException('Published tutor profile not found');
    }
    const tutor = await this.tutorsRepo.findProfileById(settings.tutorId);
    if (!tutor || tutor.verificationStatus !== 'APPROVED') {
      throw new NotFoundException('Published tutor profile not found');
    }

    const [qualifications, experiences, expertise, languages, services] = await Promise.all([
      settings.showQualifications ? this.tutorsRepo.listQualifications(tutor.id) : Promise.resolve([]),
      settings.showExperience ? this.tutorsRepo.listExperiences(tutor.id) : Promise.resolve([]),
      this.tutorsRepo.listExpertise(tutor.id),
      this.tutorsRepo.listLanguages(tutor.id),
      this.servicesRepo.listServicesByTutor(tutor.id),
    ]);

    const publishedServices = services.filter(
      (s) => s.publicationStatus === 'APPROVED' && s.serviceStatus === 'ACTIVE',
    );

    // Strictly separate public vs private fields (never return documents, userId, or contact info)
    return {
      tutorId: tutor.id,
      seoSlug: settings.seoSlug,
      displayName: settings.publicDisplayName ?? tutor.professionalDisplayName ?? 'Verified Tutor',
      headline: tutor.headline,
      biography: settings.publicBiography ?? tutor.professionalBio,
      verified: true,
      experienceYears: settings.showExperience ? tutor.experienceYears : null,
      city: settings.showCity ? tutor.city : null,
      qualifications: qualifications.map((q) => ({
        qualificationName: q.qualificationName,
        institutionName: q.institutionName,
        specialisation: q.specialisation,
        completionYear: q.completionYear,
      })),
      experiences: experiences.map((e) => ({
        organisationName: e.organisationName,
        designation: e.designation,
        startDate: e.startDate,
        endDate: e.endDate,
        currentlyWorking: e.currentlyWorking,
      })),
      expertise,
      languages: languages.map((l) => ({
        languageCode: l.languageCode,
        proficiencyLevel: l.proficiencyLevel,
      })),
      publishedServices,
      reviews: { status: 'NOT_INTEGRATED', items: [] },
    };
  }

  async getPublishedServicesForTutor(tutorId: string) {
    await this.requirePublishedTutor(tutorId);
    const services = await this.servicesRepo.listServicesByTutor(tutorId);
    const published = services.filter(
      (s) => s.publicationStatus === 'APPROVED' && s.serviceStatus === 'ACTIVE',
    );
    return { services: published };
  }

  async getAvailabilityPreview(
    tutorId: string,
    fromDate?: string,
    toDate?: string,
    viewerTimezone?: string,
  ) {
    await this.requirePublishedTutor(tutorId);
    const start = fromDate ?? new Date().toISOString().slice(0, 10);
    const end =
      toDate ?? new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const slots = await this.availabilityService.calculateSlotsForTutor(tutorId, {
      fromDate: start,
      toDate: end,
      viewerTimezone: viewerTimezone ?? 'UTC',
    });
    return { slots, reservationStatus: 'PREVIEW_ONLY' };
  }

  async listFavouriteTutors(studentId: string) {
    const favs = await this.discoveryRepo.listFavourites(studentId);
    return { favourites: favs };
  }

  async addFavouriteTutor(studentId: string, tutorId: string) {
    const tutor = await this.tutorsRepo.findProfileById(tutorId);
    if (!tutor) throw new NotFoundException('Tutor not found');
    if (tutor.userId === studentId) {
      throw new BadRequestException('Cannot favourite your own tutor profile');
    }
    return this.discoveryRepo.addFavourite(studentId, tutorId);
  }

  async removeFavouriteTutor(studentId: string, tutorId: string) {
    await this.discoveryRepo.removeFavourite(studentId, tutorId);
    return { deleted: true };
  }

  async rebuildSearchIndex(): Promise<TutorSearchProjection[]> {
    const publishedSettings = await this.discoveryRepo.listPublicSettings({
      publicationStatus: 'PUBLISHED',
    });
    const projections: TutorSearchProjection[] = [];

    for (const settings of publishedSettings) {
      const tutor = await this.tutorsRepo.findProfileById(settings.tutorId);
      if (!tutor || tutor.verificationStatus !== 'APPROVED') continue;

      const [expertise, languages, services] = await Promise.all([
        this.tutorsRepo.listExpertise(tutor.id),
        this.tutorsRepo.listLanguages(tutor.id),
        this.servicesRepo.listServicesByTutor(tutor.id),
      ]);

      const activeServices = services.filter(
        (s) => s.publicationStatus === 'APPROVED' && s.serviceStatus === 'ACTIVE',
      );
      let startingPriceMinor: number | null = null;
      let currencyCode: string | null = null;
      for (const svc of activeServices) {
        const prices = await this.servicesRepo.listPricingVersions(svc.id);
        const activePrice = prices.find((p) => p.pricingStatus === 'ACTIVE');
        if (activePrice) {
          if (startingPriceMinor === null || activePrice.amountMinor < startingPriceMinor) {
            startingPriceMinor = activePrice.amountMinor;
            currencyCode = activePrice.currencyCode;
          }
        }
      }

      projections.push({
        tutorId: tutor.id,
        seoSlug: settings.seoSlug ?? tutor.id,
        displayName: settings.publicDisplayName ?? tutor.professionalDisplayName ?? 'Tutor',
        headline: tutor.headline,
        biography: settings.publicBiography ?? tutor.professionalBio,
        experienceYears: tutor.experienceYears,
        verified: true,
        pathwayIds: Array.from(new Set(expertise.map((e) => e.educationPathwayId))),
        subjectIds: Array.from(new Set(expertise.map((e) => e.subjectId))),
        courseIds: Array.from(
          new Set(expertise.map((e) => e.courseId).filter((c): c is string => Boolean(c))),
        ),
        educationLevelIds: Array.from(
          new Set(expertise.map((e) => e.educationLevelId).filter((l): l is string => Boolean(l))),
        ),
        languages: languages.map((l) => l.languageCode),
        teachingFormats: Array.from(new Set(activeServices.map((s) => s.teachingFormat))),
        serviceTypes: Array.from(new Set(activeServices.map((s) => s.serviceType))),
        startingPriceMinor,
        currencyCode,
      });
    }

    this.searchIndexCache = projections;
    this.searchIndexBuiltAt = Date.now();
    return projections;
  }

  private invalidateSearchIndex() {
    this.searchIndexCache = null;
  }

  private async getSearchIndex(): Promise<TutorSearchProjection[]> {
    // Courses are assigned by administrators elsewhere, so the cache cannot rely on being told.
    if (this.searchIndexCache && Date.now() - this.searchIndexBuiltAt < SEARCH_INDEX_TTL_MS) return this.searchIndexCache;
    return this.rebuildSearchIndex();
  }

  private async requireTutorByUser(userId: string) {
    const tutor = await this.tutorsRepo.findProfileByUserId(userId);
    if (!tutor) throw new NotFoundException('Tutor profile not found');
    return tutor;
  }

  private async requirePublishedTutor(tutorId: string) {
    const [tutor, settings] = await Promise.all([
      this.tutorsRepo.findProfileById(tutorId),
      this.discoveryRepo.getPublicSettings(tutorId),
    ]);
    if (
      !tutor ||
      tutor.verificationStatus !== 'APPROVED' ||
      !settings ||
      settings.publicationStatus !== 'PUBLISHED'
    ) {
      throw new NotFoundException('Published tutor not found');
    }
  }
}
