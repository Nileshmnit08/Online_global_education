// What people who cannot edit a course may receive about its material (EDU-WEB-029).
import { LearningResourceRecord, LessonResourceLinkRecord } from './interfaces/learning-content.interfaces';

const STAFF_ONLY = new Set(['TUTOR_ONLY', 'ADMIN_ONLY']);

/**
 * The links a learner may see. Visitors and students who are not enrolled get only material marked for
 * public preview; enrolled students get everything that is not for staff.
 */
export function learnerResources(
  links: LessonResourceLinkRecord[],
  viewer: { enrolled: boolean; institutionIds?: string[] },
): LessonResourceLinkRecord[] {
  return links.filter(({ resource }) => {
    if (!resource || resource.scanStatus !== 'CLEAN') return false;
    if (STAFF_ONLY.has(resource.accessLevel) || resource.status === 'DELETED' || resource.status === 'ARCHIVED') return false;
    if (resource.accessLevel === 'INSTITUTION_ONLY') {
      return !!resource.institutionId && !!viewer.institutionIds?.includes(resource.institutionId);
    }
    return viewer.enrolled || resource.accessLevel === 'PUBLIC_PREVIEW';
  });
}

/** Removes where a file is stored and who owns it. */
export function publicLink<T extends { resource?: LearningResourceRecord }>(link: T) {
  if (!link.resource) return link;
  const { storageKey: _key, checksumSha256: _checksum, ownerUserId: _owner, institutionId: _institution, ...resource } = link.resource;
  return { ...link, resource };
}

/** Removes the account that created a record. */
export function withoutAuthor<T extends object>(record: T): Omit<T, 'createdBy'> {
  const { createdBy: _author, ...rest } = record as T & { createdBy?: unknown };
  return rest as Omit<T, 'createdBy'>;
}
