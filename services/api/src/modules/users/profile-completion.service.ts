import { Injectable } from '@nestjs/common';

export interface CompletionWeights {
  fullName: number;
  profilePhoto: number;
  verifiedEmail: number;
  verifiedMobile: number;
  countryAndCity: number;
  languageAndTimezone: number;
  roleSpecific: number;
}

export interface ProfileCompletionInput {
  roles: string[];
  firstName?: string | null;
  lastName?: string | null;
  profilePhotoId?: string | null;
  emailVerified: boolean;
  mobileVerified: boolean;
  countryCode?: string | null;
  city?: string | null;
  preferredLanguage?: string | null;
  timezone?: string | null;
  hasRoleSpecificDetails: boolean;
}

export interface ProfileCompletionOutput {
  percentage: number;
  missingFields: string[];
  weightsApplied: CompletionWeights;
}

const DEFAULT_WEIGHTS_BY_ROLE: Record<string, CompletionWeights> = {
  STUDENT: {
    fullName: 15,
    profilePhoto: 10,
    verifiedEmail: 15,
    verifiedMobile: 15,
    countryAndCity: 10,
    languageAndTimezone: 10,
    roleSpecific: 25,
  },
  PARENT: {
    fullName: 20,
    profilePhoto: 5,
    verifiedEmail: 20,
    verifiedMobile: 20,
    countryAndCity: 10,
    languageAndTimezone: 10,
    roleSpecific: 15,
  },
  TUTOR: {
    fullName: 15,
    profilePhoto: 10,
    verifiedEmail: 15,
    verifiedMobile: 15,
    countryAndCity: 10,
    languageAndTimezone: 10,
    roleSpecific: 25,
  },
};

@Injectable()
export class ProfileCompletionService {
  calculate(input: ProfileCompletionInput, activeRole?: string): ProfileCompletionOutput {
    const primaryRole = activeRole ?? input.roles[0] ?? 'STUDENT';
    const weights =
      DEFAULT_WEIGHTS_BY_ROLE[primaryRole] ?? DEFAULT_WEIGHTS_BY_ROLE.STUDENT;

    let score = 0;
    const missingFields: string[] = [];

    if (input.firstName && input.lastName) {
      score += weights.fullName;
    } else {
      missingFields.push('fullName');
    }

    if (input.profilePhotoId) {
      score += weights.profilePhoto;
    } else {
      missingFields.push('profilePhoto');
    }

    if (input.emailVerified) {
      score += weights.verifiedEmail;
    } else {
      missingFields.push('verifiedEmail');
    }

    if (input.mobileVerified) {
      score += weights.verifiedMobile;
    } else {
      missingFields.push('verifiedMobile');
    }

    if (input.countryCode && input.city) {
      score += weights.countryAndCity;
    } else {
      missingFields.push('countryAndCity');
    }

    if (input.preferredLanguage && input.timezone) {
      score += weights.languageAndTimezone;
    } else {
      missingFields.push('languageAndTimezone');
    }

    if (input.hasRoleSpecificDetails) {
      score += weights.roleSpecific;
    } else {
      missingFields.push('roleSpecificDetails');
    }

    return {
      percentage: Math.min(100, score),
      missingFields,
      weightsApplied: weights,
    };
  }
}
