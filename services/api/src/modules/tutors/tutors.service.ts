import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ACADEMIC_REPOSITORY, IAcademicRepository } from '../academic/interfaces/academic.interfaces';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AdminTutorApplicationsQueryDto,
  AdminTutorDecisionDto,
  CreateTutorExperienceDto,
  CreateTutorExpertiseDto,
  CreateTutorQualificationDto,
  InitTutorOnboardingDto,
  SubmitTutorApplicationDto,
  UpdateTutorExpertiseDto,
  UpdateTutorExperienceDto,
  UpdateTutorLanguagesDto,
  UpdateTutorProfileDto,
  UpdateTutorQualificationDto,
  UploadTutorDocumentDto,
} from './dto/tutors.dto';
import {
  ITutorsRepository,
  MAX_TUTOR_DOCUMENTS,
  TUTORS_REPOSITORY,
  TUTOR_PENDING_STATUSES,
  TUTOR_SUBMITTABLE_STATUSES,
  TUTOR_VERIFICATION_STATUSES,
  TutorDocumentRecord,
  TutorProfileRecord,
  TutorSectionCounts,
  TutorSubjectExpertiseRecord,
  TutorVerificationStatus,
} from './interfaces/tutors.interfaces';

/** Applications on one page of the admin review list unless the caller asks for fewer or more (at most 100). */
const DEFAULT_APPLICATIONS_PAGE = 25;
/** The shortest reason an administrator may give for rejecting or suspending a tutor. */
const MIN_DECISION_REASON_LENGTH = 5;
/** An application can be approved or rejected only while it is waiting on, or being worked on by, a reviewer. */
const DECIDABLE_STATUSES: readonly TutorVerificationStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'ADDITIONAL_INFORMATION_REQUIRED',
];

/** What a tutor may see of a verification document: never the storage path, and never who reviewed it. */
function documentView(d: TutorDocumentRecord) {
  return {
    id: d.id,
    documentType: d.documentType,
    documentName: d.documentName,
    mimeType: d.mimeType,
    fileSize: d.fileSize,
    verificationStatus: d.verificationStatus,
    rejectionReason: d.rejectionReason,
    uploadedAt: d.uploadedAt,
  };
}
import type { SubjectRecord } from '../academic/interfaces/academic.interfaces';

/** What adding several expertise entries in one request shares, so it is read once. */
interface ExpertiseContext {
  existing: TutorSubjectExpertiseRecord[];
  lists?: Promise<[Awaited<ReturnType<IAcademicRepository['listPathways']>>, Awaited<ReturnType<IAcademicRepository['listLevels']>>]>;
}

@Injectable()
export class TutorsService {
  constructor(
    @Inject(TUTORS_REPOSITORY) private readonly repo: ITutorsRepository,
    @Inject(ACADEMIC_REPOSITORY) private readonly academicRepo: IAcademicRepository,
    private readonly notificationsService: NotificationsService,
  ) {}

  async initOnboarding(userId: string, dto: InitTutorOnboardingDto) {
    let profile = await this.repo.findProfileByUserId(userId);
    if (!profile) {
      profile = await this.repo.upsertProfile(userId, {
        verificationStatus: 'DRAFT',
        profileStatus: 'DRAFT',
        onboardingStatus: 'IN_PROGRESS',
      });
    }
    if (dto.categoryCodes?.length) {
      await this.repo.setTutorCategories(profile.id, dto.categoryCodes);
    }
    return this.getFullTutorProfile(userId);
  }

  async getFullTutorProfile(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    const { categories, qualifications, experiences, expertise, languages, documents } =
      await this.repo.getProfileSections(profile.id);

    const completion = this.computeCompletion(
      profile,
      categories.length,
      qualifications.length,
      experiences.length,
      expertise.length,
      languages.length,
      documents.length,
    );

    if (completion.percentage !== profile.profileCompletionPercentage) {
      await this.repo.upsertProfile(userId, { profileCompletionPercentage: completion.percentage });
      profile.profileCompletionPercentage = completion.percentage;
    }

    return {
      profile,
      categories,
      qualifications,
      experiences,
      expertise,
      languages,
      documents,
      completion,
    };
  }

  async updateProfile(userId: string, dto: UpdateTutorProfileDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);

    // A field that was not sent is left alone; one sent empty was cleared, and is stored as absent.
    const cleared = (v: string) => (v.trim() ? v : null);
    await this.repo.upsertProfile(userId, {
      ...(dto.professionalDisplayName !== undefined
        ? { professionalDisplayName: cleared(dto.professionalDisplayName) }
        : {}),
      ...(dto.headline !== undefined ? { headline: cleared(dto.headline) } : {}),
      ...(dto.professionalBio !== undefined ? { professionalBio: cleared(dto.professionalBio) } : {}),
      ...(dto.countryId !== undefined ? { countryId: dto.countryId } : {}),
      ...(dto.city !== undefined ? { city: cleared(dto.city) } : {}),
      ...(dto.timezone !== undefined ? { timezone: cleared(dto.timezone) } : {}),
      ...(dto.currentDesignation !== undefined
        ? { currentDesignation: cleared(dto.currentDesignation) }
        : {}),
      ...(dto.organisationName !== undefined ? { organisationName: cleared(dto.organisationName) } : {}),
      ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
      ...(dto.profilePhotoReference !== undefined
        ? { profilePhotoReference: dto.profilePhotoReference }
        : {}),
    });

    if (dto.categoryCodes) {
      await this.repo.setTutorCategories(profile.id, dto.categoryCodes);
    }

    return this.getFullTutorProfile(userId);
  }

  // --- Qualifications ---

  async listQualifications(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    return { qualifications: await this.repo.listQualifications(profile.id) };
  }

  async addQualification(userId: string, dto: CreateTutorQualificationDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    return this.repo.createQualification({
      tutorId: profile.id,
      qualificationName: dto.qualificationName.trim(),
      institutionName: dto.institutionName.trim(),
      specialisation: dto.specialisation ?? null,
      countryId: dto.countryId ?? null,
      completionYear: dto.completionYear ?? null,
      verificationStatus: 'PENDING',
      documentReference: dto.documentReference ?? null,
    });
  }

  async updateQualification(userId: string, id: string, dto: UpdateTutorQualificationDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    const existing = await this.repo.findQualificationById(id);
    if (!existing) throw new NotFoundException('Qualification not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot modify another tutor’s qualification');
    }
    return this.repo.updateQualification(id, dto);
  }

  async removeQualification(userId: string, id: string) {
    const profile = await this.ensureTutorProfile(userId);
    const existing = await this.repo.findQualificationById(id);
    if (!existing) throw new NotFoundException('Qualification not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot delete another tutor’s qualification');
    }
    await this.repo.deleteQualification(id);
    return { deleted: true };
  }

  // --- Experience ---

  async listExperience(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    return { experiences: await this.repo.listExperiences(profile.id) };
  }

  async addExperience(userId: string, dto: CreateTutorExperienceDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    this.assertDateOrder(dto.startDate, dto.currentlyWorking ? null : dto.endDate);
    return this.repo.createExperience({
      tutorId: profile.id,
      organisationName: dto.organisationName.trim(),
      designation: dto.designation.trim(),
      startDate: new Date(dto.startDate),
      endDate: dto.endDate && !dto.currentlyWorking ? new Date(dto.endDate) : null,
      currentlyWorking: dto.currentlyWorking ?? false,
      description: dto.description ?? null,
    });
  }

  async updateExperience(userId: string, id: string, dto: UpdateTutorExperienceDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    const existing = await this.repo.findExperienceById(id);
    if (!existing) throw new NotFoundException('Experience record not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot modify another tutor’s experience');
    }
    const working = dto.currentlyWorking ?? existing.currentlyWorking;
    this.assertDateOrder(dto.startDate ?? existing.startDate, working ? null : (dto.endDate ?? existing.endDate));
    return this.repo.updateExperience(id, {
      ...(dto.startDate !== undefined ? { startDate: new Date(dto.startDate) } : {}),
      ...(dto.organisationName !== undefined ? { organisationName: dto.organisationName } : {}),
      ...(dto.designation !== undefined ? { designation: dto.designation } : {}),
      // A role still held has no end date.
      ...(working ? { endDate: null } : dto.endDate !== undefined ? { endDate: new Date(dto.endDate) } : {}),
      ...(dto.currentlyWorking !== undefined ? { currentlyWorking: dto.currentlyWorking } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
    });
  }

  async removeExperience(userId: string, id: string) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    const existing = await this.repo.findExperienceById(id);
    if (!existing) throw new NotFoundException('Experience record not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot modify another tutor’s experience');
    }
    await this.repo.deleteExperience(id);
    return { removed: true };
  }

  private assertDateOrder(start: string | Date, end?: string | Date | null) {
    if (end && new Date(end) < new Date(start)) {
      throw new BadRequestException('The end date cannot be before the start date');
    }
  }

  // --- Subject & Course Expertise ---

  async listExpertise(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    return { expertise: await this.repo.listExpertise(profile.id) };
  }

  async addExpertise(userId: string, dto: CreateTutorExpertiseDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    return this.addExpertiseFor(profile.id, dto, { existing: await this.repo.listExpertise(profile.id) });
  }

  /**
   * Several subjects in one request. What every subject shares (the profile, the pathway and level lists, the
   * tutor's existing entries) is read once, so adding five subjects costs little more than adding one; the page
   * used to send one request, each repeating all of it, per subject. Each entry succeeds or fails on its own, as
   * it did when sent separately, and the answer says which.
   */
  async addExpertiseBatch(userId: string, items: CreateTutorExpertiseDto[]) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    const ctx: ExpertiseContext = { existing: await this.repo.listExpertise(profile.id) };
    const results: Array<
      | { index: number; ok: true; expertise: TutorSubjectExpertiseRecord }
      | { index: number; ok: false; statusCode: number; message: string }
    > = [];
    // In order, not in parallel: a later entry is checked against the earlier ones (duplicates inside one request).
    for (const [index, dto] of items.entries()) {
      try {
        const expertise = await this.addExpertiseFor(profile.id, dto, ctx);
        ctx.existing.push(expertise);
        results.push({ index, ok: true, expertise });
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        results.push({ index, ok: false, statusCode: e.getStatus(), message: e.message });
      }
    }
    return { results, added: results.filter((r) => r.ok).length };
  }

  private async addExpertiseFor(tutorId: string, dto: CreateTutorExpertiseDto, ctx: ExpertiseContext) {
    // Expertise linked to a course grants access to it, so only an administrator may make that link.
    if (dto.courseId) {
      throw new ForbiddenException('Only an administrator can assign you to a course.');
    }
    const subject = await this.academicRepo.findSubjectById(dto.subjectId);
    if (!subject) {
      await this.explainMissingCatalogueEntry(dto);
      throw new BadRequestException('Invalid subjectId');
    }
    if (!subject.isActive) {
      if (!(await this.academicRepo.findPathwayById(dto.educationPathwayId))) throw new BadRequestException('Invalid educationPathwayId');
      throw new BadRequestException('This subject is not currently offered.');
    }
    // The pathway and level must be ones the catalogue offers for this subject (the same rule the options list applies).
    const options = await this.expertiseOptionsFor(subject, ctx);
    const offered = options.pathways.find((p) => p.id === dto.educationPathwayId);
    if (!offered) {
      // Tell a pathway that does not exist from one the subject is simply not offered in.
      if (!(await this.academicRepo.findPathwayById(dto.educationPathwayId))) throw new BadRequestException('Invalid educationPathwayId');
      throw new BadRequestException('This subject is not offered in the selected pathway.');
    }
    if (dto.educationLevelId && !offered.levels.some((l) => l.id === dto.educationLevelId)) {
      if (!(await this.academicRepo.findLevelById(dto.educationLevelId))) throw new BadRequestException('Invalid educationLevelId');
      throw new BadRequestException('This specialisation (education level) does not belong to the selected subject and pathway.');
    }

    const duplicate = ctx.existing.some(
      (e) =>
        e.educationPathwayId === dto.educationPathwayId &&
        e.subjectId === dto.subjectId &&
        (e.courseId ?? null) === (dto.courseId ?? null) &&
        (e.educationLevelId ?? null) === (dto.educationLevelId ?? null),
    );
    if (duplicate) {
      throw new ConflictException('Duplicate subject expertise assignment');
    }

    return this.repo.createExpertise({
      tutorId,
      educationPathwayId: dto.educationPathwayId,
      subjectId: dto.subjectId,
      courseId: dto.courseId ?? null,
      educationLevelId: dto.educationLevelId ?? null,
      expertiseDescription: dto.expertiseDescription ?? null,
      experienceYears: dto.experienceYears ?? 0,
    });
  }

  /** Pathway is reported before subject, as when both were looked up first. */
  private async explainMissingCatalogueEntry(dto: CreateTutorExpertiseDto) {
    if (!(await this.academicRepo.findPathwayById(dto.educationPathwayId))) throw new BadRequestException('Invalid educationPathwayId');
  }
  async removeExpertise(userId: string, id: string) {
    const profile = await this.ensureTutorProfile(userId);
    const existing = await this.repo.findExpertiseById(id);
    if (!existing) throw new NotFoundException('Expertise record not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot remove another tutor’s expertise');
    }
    // An entry tied to a course is what lets the tutor teach that course, so it is not removed from here.
    if (existing.courseId) {
      throw new ConflictException('This subject is linked to a course. Ask an administrator to change it.');
    }
    await this.repo.deleteExpertise(id);
    return { deleted: true };
  }

  /** Only the description and years of experience may change; the catalogue-backed fields never do. */
  async updateExpertise(userId: string, id: string, dto: UpdateTutorExpertiseDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    const existing = await this.repo.findExpertiseById(id);
    if (!existing) throw new NotFoundException('Expertise record not found');
    if (existing.tutorId !== profile.id) {
      throw new ForbiddenException('Cannot change another tutor’s expertise');
    }
    return this.repo.updateExpertise(id, {
      ...(dto.expertiseDescription !== undefined ? { expertiseDescription: dto.expertiseDescription.trim() || null } : {}),
      ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
    });
  }

  /**
   * The pathways, and the levels within each, a tutor may pick for a subject. A subject the catalogue maps to particular
   * levels is limited to those; a subject with no mapping can be taught at any published level of any active pathway.
   */
  async expertiseOptions(subjectId: string) {
    const subject = await this.academicRepo.findSubjectById(subjectId);
    if (!subject) throw new BadRequestException('Invalid subjectId');
    return this.expertiseOptionsFor(subject);
  }

  private async expertiseOptionsFor(subject: SubjectRecord, ctx?: ExpertiseContext) {
    const subjectId = subject.id;
    // The pathway and level lists do not depend on the subject, so a batch reads them once.
    const lists = ctx
      ? (ctx.lists ??= Promise.all([this.academicRepo.listPathways({ limit: 100, page: 1 }), this.academicRepo.listLevels({ limit: 100, page: 1 })]))
      : Promise.all([this.academicRepo.listPathways({ limit: 100, page: 1 }), this.academicRepo.listLevels({ limit: 100, page: 1 })]);
    const [[pathways, levels], mappings] = await Promise.all([lists, this.academicRepo.listSubjectMappings({ subjectId })]);
    const mapped = new Set(mappings.filter((m) => m.status === 'ACTIVE').map((m) => m.educationLevelId));
    const published = levels.items.filter((l) => l.status === 'PUBLISHED' && (mapped.size === 0 || mapped.has(l.id)));
    return {
      subject: { id: subject.id, name: subject.name, category: subject.subjectCategory },
      pathways: pathways.items
        .filter((p) => p.isActive)
        .map((p) => ({ id: p.id, name: p.pathwayName, levels: published.filter((l) => l.pathwayId === p.id).map((l) => ({ id: l.id, name: l.name })) }))
        // A mapped subject is offered only in the pathways that hold one of its levels.
        .filter((p) => mapped.size === 0 || p.levels.length > 0),
    };
  }

  // --- Teaching Languages ---

  async listLanguages(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    return { languages: await this.repo.listLanguages(profile.id) };
  }

  async updateLanguages(userId: string, dto: UpdateTutorLanguagesDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);
    return {
      languages: await this.repo.replaceLanguages(profile.id, dto.languages),
    };
  }

  // --- Private Documents ---

  async uploadDocument(userId: string, dto: UploadTutorDocumentDto) {
    const profile = await this.ensureTutorProfile(userId);
    this.assertNotSuspended(profile);

    // The reference must name an object under this tutor's own private folder. A tutor can therefore not
    // register another tutor's file (or a path that climbs out of the folder) as their own document.
    const prefix = `private/tutors/${profile.id}/`;
    const leaf = dto.storageReference.startsWith(prefix) ? dto.storageReference.slice(prefix.length) : '';
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/.test(leaf) || leaf.includes('..')) {
      throw new BadRequestException('A document reference must be a file in your own private folder');
    }

    const existing = await this.repo.listDocuments(profile.id);
    // Sending the same reference again (a retry, a double click) returns the document already recorded.
    const same = existing.find((d) => d.storageReference === dto.storageReference);
    if (same) return documentView(same);
    if (existing.length >= MAX_TUTOR_DOCUMENTS) {
      throw new BadRequestException(`At most ${MAX_TUTOR_DOCUMENTS} verification documents can be kept`);
    }

    return documentView(
      await this.repo.createDocument({
        tutorId: profile.id,
        documentType: dto.documentType,
        documentName: dto.documentName,
        storageReference: dto.storageReference,
        mimeType: dto.mimeType,
        fileSize: dto.fileSize,
        verificationStatus: 'PENDING',
        reviewedBy: null,
        reviewedAt: null,
        rejectionReason: null,
      }),
    );
  }

  async listDocuments(userId: string) {
    const profile = await this.ensureTutorProfile(userId);
    return { documents: (await this.repo.listDocuments(profile.id)).map(documentView) };
  }

  // --- Submit & Verification Status ---

  async submitApplication(userId: string, dto: SubmitTutorApplicationDto) {
    if (!dto.declarationAccepted) {
      throw new BadRequestException('Verification declaration must be accepted');
    }
    const { profile, counts } = await this.snapshot(userId);
    this.assertNotSuspended(profile);

    // Waiting for a reviewer already: a second click or a retried request changes nothing and says so.
    if (TUTOR_PENDING_STATUSES.includes(profile.verificationStatus)) return this.submission(profile, true);
    if (profile.verificationStatus === 'APPROVED') {
      throw new ConflictException('Your profile is already verified');
    }

    // The server decides completeness itself, from the stored profile; nothing the browser says is trusted.
    const { completion } = this.completionFor(profile, counts);
    if (completion.missingItems.length > 0) {
      throw new BadRequestException(
        `Profile incomplete before submission: ${completion.missingItems.join(', ')}`,
      );
    }

    const updated = await this.repo.transitionVerification(userId, TUTOR_SUBMITTABLE_STATUSES, {
      onboardingStatus: 'COMPLETED',
      profileStatus: 'ACTIVE',
      verificationStatus: 'SUBMITTED',
      submittedAt: new Date(),
    });
    if (updated) return this.submission(updated, false);

    // Another request got there first. If it was a submission, this one is its duplicate.
    const now = await this.repo.findProfileByUserId(userId);
    if (now && TUTOR_PENDING_STATUSES.includes(now.verificationStatus)) return this.submission(now, true);
    throw new ConflictException('Your verification status changed. Reload the page and try again.');
  }

  private submission(profile: TutorProfileRecord, alreadySubmitted: boolean) {
    return {
      tutorId: profile.id,
      verificationStatus: profile.verificationStatus,
      submittedAt: profile.submittedAt,
      alreadySubmitted,
    };
  }

  /**
   * What the profile page needs to show the verification card, and nothing else: the status, the dates, the
   * reviewer's message to the tutor (never the reviewer's own notes), and which requirements are met. The same
   * rule that decides whether a submission is accepted decides `canSubmit`.
   */
  async getVerificationStatus(userId: string) {
    // Two statements: the profile with its section counts, then the latest decision.
    const { profile, counts } = await this.snapshot(userId);
    const { completion, requirements } = this.completionFor(profile, counts);
    const latest = await this.repo.findLatestVerificationReview(profile.id);
    const status = profile.verificationStatus;
    // A reviewer's message is shown only while it is still the current decision.
    const feedback =
      latest && latest.reviewStatus === status && (status === 'ADDITIONAL_INFORMATION_REQUIRED' || status === 'REJECTED')
        ? { decision: status, message: latest.additionalInformationRequested, decidedAt: latest.reviewedAt }
        : null;
    const canSubmit =
      TUTOR_SUBMITTABLE_STATUSES.includes(status) && completion.missingItems.length === 0;
    return {
      tutorId: profile.id,
      onboardingStatus: profile.onboardingStatus,
      verificationStatus: status,
      profileCompletionPercentage: completion.percentage,
      submittedAt: profile.submittedAt,
      verifiedAt: profile.verifiedAt,
      // Kept for existing callers.
      additionalInformationRequested: latest?.additionalInformationRequested ?? null,
      feedback,
      requirements,
      canSubmit,
    };
  }

  /** The tutor's profile and section counts in one read; the profile is created first if the tutor has none yet. */
  private async snapshot(userId: string) {
    const found = await this.repo.getVerificationSnapshot(userId);
    if (found) return found;
    await this.ensureTutorProfile(userId);
    const created = await this.repo.getVerificationSnapshot(userId);
    if (!created) throw new NotFoundException('Tutor profile not found');
    return created;
  }

  /** Completeness and the requirement checklist worked out from the counts; the one place both are derived. */
  private completionFor(profile: TutorProfileRecord, s: TutorSectionCounts) {
    const completion = this.computeCompletion(
      profile,
      s.categories,
      s.qualifications,
      s.experiences,
      s.expertise,
      s.languages,
      s.documents,
    );
    const missing = new Set(completion.missingItems);
    const requirements = {
      // What the platform has always required before a submission is accepted.
      mandatory: [
        'professionalDisplayName_and_headline',
        'tutor_categories',
        'qualifications',
        'subject_expertise',
        'teaching_languages',
        'verification_documents',
      ].map((code) => ({ code, met: !missing.has(code) })),
      // Recommended; they raise the completion figure but never block a submission.
      optional: [
        { code: 'teaching_experience', met: s.experiences > 0 },
        { code: 'professional_biography', met: !!profile.professionalBio?.trim() },
        { code: 'profile_photo', met: !!profile.profilePhotoReference },
      ],
    };
    return { completion, requirements };
  }

  // --- Admin Verification Workflows ---

  /**
   * One page of applications for the review list, with the number in every status for the filter badges.
   * Completeness is worked out here from each tutor's section counts, by the same rule the tutor sees on their own
   * profile, so the list never shows a stale stored figure.
   */
  async listAdminApplications(query: AdminTutorApplicationsQueryDto) {
    const limit = query.limit ?? DEFAULT_APPLICATIONS_PAGE;
    const offset = query.offset ?? 0;
    const [page, byStatus] = await Promise.all([
      this.repo.listApplicationsPage({
        verificationStatus: query.status,
        search: query.query?.trim() || undefined,
        limit,
        offset,
      }),
      this.repo.countApplicationsByStatus(),
    ]);
    const applications = page.rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      professionalDisplayName: row.professionalDisplayName,
      headline: row.headline,
      tutorEmail: row.tutorEmail,
      verificationStatus: row.verificationStatus,
      profileCompletionPercentage: this.computeCompletion(
        row,
        row.counts.categories,
        row.counts.qualifications,
        row.counts.experiences,
        row.counts.expertise,
        row.counts.languages,
        row.counts.documents,
      ).percentage,
      submittedAt: row.submittedAt,
      updatedAt: row.updatedAt,
    }));
    const counts: Record<string, number> = { ALL: 0 };
    for (const status of TUTOR_VERIFICATION_STATUSES) counts[status] = byStatus[status] ?? 0;
    counts.ALL = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return { applications, total: page.total, limit, offset, counts };
  }

  async getAdminApplicationDetail(tutorId: string) {
    const profile = await this.repo.findProfileById(tutorId);
    if (!profile) throw new NotFoundException('Tutor application not found');
    const [categories, qualifications, experiences, expertise, languages, documents, reviews] =
      await Promise.all([
        this.repo.getTutorCategories(profile.id),
        this.repo.listQualifications(profile.id),
        this.repo.listExperiences(profile.id),
        this.repo.listExpertise(profile.id),
        this.repo.listLanguages(profile.id),
        this.repo.listDocuments(profile.id),
        this.repo.listVerificationReviews(profile.id),
      ]);
    return {
      profile,
      categories,
      qualifications,
      experiences,
      expertise,
      languages,
      documents,
      reviews,
    };
  }

  /**
   * Records an administrator's decision. The status change and its review row are written together and only while the
   * application is still in a state this decision may follow, so two reviewers (or a double click) cannot both succeed
   * and a draft that never reached review cannot be approved.
   */
  private async decide(
    reviewerUserId: string,
    tutorId: string,
    decision: {
      from: readonly TutorVerificationStatus[];
      to: TutorVerificationStatus;
      data?: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>;
      reviewNotes: string | null;
      additionalInformationRequested?: string | null;
      selfMessage: string;
    },
  ): Promise<TutorProfileRecord> {
    const profile = await this.requireTutorById(tutorId);
    if (profile.userId === reviewerUserId) throw new ForbiddenException(decision.selfMessage);
    const updated = await this.repo.decideVerification({
      tutorId: profile.id,
      from: decision.from,
      data: { verificationStatus: decision.to, ...decision.data },
      review: {
        reviewerUserId,
        reviewStatus: decision.to,
        reviewNotes: decision.reviewNotes,
        additionalInformationRequested: decision.additionalInformationRequested ?? null,
      },
    });
    if (!updated) {
      const current = (await this.repo.findProfileById(tutorId))?.verificationStatus ?? profile.verificationStatus;
      throw new ConflictException(
        `This application is ${current.toLowerCase().replace(/_/g, ' ')}, so that decision cannot be made. Refresh the list to see its current status.`,
      );
    }
    return updated;
  }

  async approveTutor(reviewerUserId: string, tutorId: string, dto: AdminTutorDecisionDto) {
    const now = new Date();
    const updated = await this.decide(reviewerUserId, tutorId, {
      from: DECIDABLE_STATUSES,
      to: 'APPROVED',
      data: { verifiedAt: now },
      reviewNotes: dto.reviewNotes?.trim() || null,
      selfMessage: 'Tutors cannot approve their own application',
    });
    await this.safeNotifyTutor(
      updated.userId,
      'TUTOR_APPROVED',
      'Tutor Verification Approved',
      'Your professional tutor profile has been approved.',
    );
    return { tutorId: updated.id, verificationStatus: updated.verificationStatus, verifiedAt: now };
  }

  async rejectTutor(reviewerUserId: string, tutorId: string, dto: AdminTutorDecisionDto) {
    const reason = this.requireReason(dto.reviewNotes, 'reject an application');
    const updated = await this.decide(reviewerUserId, tutorId, {
      from: DECIDABLE_STATUSES,
      to: 'REJECTED',
      reviewNotes: reason,
      // The message the tutor is shown with the decision. reviewNotes stays the reviewers' own and is never sent to a tutor.
      additionalInformationRequested: dto.additionalInformationRequested ?? null,
      selfMessage: 'Tutors cannot review their own application',
    });
    await this.safeNotifyTutor(
      updated.userId,
      'TUTOR_REJECTED',
      'Tutor Verification Update',
      'Your tutor application was not approved. Check verification status for details.',
    );
    return { tutorId: updated.id, verificationStatus: updated.verificationStatus };
  }

  async requestAdditionalInformation(
    reviewerUserId: string,
    tutorId: string,
    dto: AdminTutorDecisionDto,
  ) {
    const updated = await this.decide(reviewerUserId, tutorId, {
      from: TUTOR_PENDING_STATUSES,
      to: 'ADDITIONAL_INFORMATION_REQUIRED',
      reviewNotes: dto.reviewNotes?.trim() || null,
      additionalInformationRequested:
        dto.additionalInformationRequested ?? 'Additional verification details required',
      selfMessage: 'Tutors cannot review their own application',
    });
    await this.safeNotifyTutor(
      updated.userId,
      'TUTOR_INFO_REQUIRED',
      'Additional Information Required',
      dto.additionalInformationRequested ?? 'Please update your tutor verification documents.',
    );
    return { tutorId: updated.id, verificationStatus: updated.verificationStatus };
  }

  async suspendTutor(reviewerUserId: string, tutorId: string, dto: AdminTutorDecisionDto) {
    const reason = this.requireReason(dto.reviewNotes, 'suspend a tutor');
    // Only an approved tutor can be suspended; an applicant who should not proceed is rejected instead.
    const updated = await this.decide(reviewerUserId, tutorId, {
      from: ['APPROVED'],
      to: 'SUSPENDED',
      reviewNotes: reason,
      selfMessage: 'Tutors cannot review their own application',
    });
    return { tutorId: updated.id, verificationStatus: updated.verificationStatus };
  }

  /** A rejection or suspension is on record against a person, so it must say why. */
  private requireReason(value: string | undefined, action: string): string {
    const reason = value?.trim() ?? '';
    if (reason.length < MIN_DECISION_REASON_LENGTH) {
      throw new BadRequestException(
        `Give a reason of at least ${MIN_DECISION_REASON_LENGTH} characters to ${action}.`,
      );
    }
    return reason;
  }

  async getVerificationHistory(tutorId: string) {
    await this.requireTutorById(tutorId);
    return { reviews: await this.repo.listVerificationReviews(tutorId) };
  }

  private async ensureTutorProfile(userId: string): Promise<TutorProfileRecord> {
    const existing = await this.repo.findProfileByUserId(userId);
    if (existing) return existing;
    return this.repo.upsertProfile(userId, {
      verificationStatus: 'DRAFT',
      profileStatus: 'DRAFT',
      onboardingStatus: 'IN_PROGRESS',
    });
  }

  private async requireTutorById(tutorId: string): Promise<TutorProfileRecord> {
    const profile = await this.repo.findProfileById(tutorId);
    if (!profile) throw new NotFoundException('Tutor profile not found');
    return profile;
  }

  private assertNotSuspended(profile: TutorProfileRecord) {
    if (profile.verificationStatus === 'SUSPENDED') {
      throw new ForbiddenException('Suspended tutor accounts cannot modify onboarding or teach');
    }
  }

  private computeCompletion(
    profile: Pick<TutorProfileRecord, 'professionalDisplayName' | 'headline'>,
    categoriesCount: number,
    qualCount: number,
    expCount: number,
    expertiseCount: number,
    langCount: number,
    docCount: number,
  ) {
    const missingItems: string[] = [];
    let score = 0;
    if (profile.professionalDisplayName && profile.headline) score += 20;
    else missingItems.push('professionalDisplayName_and_headline');

    if (categoriesCount > 0) score += 10;
    else missingItems.push('tutor_categories');

    if (qualCount > 0) score += 20;
    else missingItems.push('qualifications');

    if (expCount > 0) score += 10;
    if (expertiseCount > 0) score += 20;
    else missingItems.push('subject_expertise');

    if (langCount > 0) score += 10;
    else missingItems.push('teaching_languages');

    if (docCount > 0) score += 10;
    else missingItems.push('verification_documents');

    return { percentage: Math.min(100, score), missingItems };
  }

  private async safeNotifyTutor(
    userId: string,
    notificationType: string,
    title: string,
    message: string,
  ) {
    try {
      await this.notificationsService.dispatchNotification({
        recipientUserId: userId,
        notificationType,
        category: 'PLATFORM',
        title,
        message,
        sourceModule: 'TUTORS',
        sendEmail: true,
      });
    } catch {
      // Do not fail admin review if mock/external notification user lookup is absent in isolated unit tests
    }
  }
}
