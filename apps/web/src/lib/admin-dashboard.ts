export type RegistrationGranularity = 'daily' | 'weekly' | 'monthly';
export type ActivityCategory = 'all' | 'authorization' | 'authentication' | 'content';
export type DatePreset = '7d' | '30d' | '90d' | 'custom';

export interface SuperAdminOverviewResponse {
  overview: {
    totalStudents: number;
    activeStudents: number;
    totalTutors: number;
    approvedTutors: number;
    pendingTutorVerification: number;
    totalCourses: number;
    publishedCourses: number;
    draftCourses: number;
    totalClasses: number;
    upcomingClasses: number;
    completedClasses: number;
    cancelledClasses: number;
  };
  registrations: {
    granularity: RegistrationGranularity;
    timezone: string;
    startDate: string;
    endDate: string;
    totals: {
      students: number;
      tutors: number;
      combined: number;
    };
    series: Array<{
      bucket: string;
      students: number;
      tutors: number;
      total: number;
    }>;
  };
  academic: {
    courses: {
      total: number;
      published: number;
      draft: number;
      activeEnrolments: number;
    };
    classes: {
      total: number;
      upcoming: number;
      completed: number;
      cancelled: number;
    };
    assignments: {
      totalSubmissions: number;
      pendingEvaluations: number;
      publishedEvaluations: number;
    };
    examinations: {
      totalExams: number;
      totalAttempts: number;
      submittedAttempts: number;
      publishedResults: number;
    };
  };
  pendingActions: {
    tutorVerification: number;
    contentReviews: number;
    tutorServices: number;
    accountIssues: number;
    pendingEvaluations: number;
    supportTicketsSupported: boolean;
  };
}

export interface ActivityFeedResponse {
  items: Array<{
    id: string;
    category: Exclude<ActivityCategory, 'all'>;
    action: string;
    resourceType: string;
    actorLabel: string;
    summary: string;
    createdAt: string;
  }>;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function dateRangeForPreset(preset: Exclude<DatePreset, 'custom'>, now = new Date()): { startDate: string; endDate: string } {
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const end = new Date(now);
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

export function buildOverviewQuery(params: {
  startDate?: string;
  endDate?: string;
  granularity: RegistrationGranularity;
  timezone?: string;
}): string {
  const search = new URLSearchParams();
  if (params.startDate) search.set('startDate', `${params.startDate}T00:00:00.000Z`);
  if (params.endDate) search.set('endDate', `${params.endDate}T23:59:59.999Z`);
  search.set('granularity', params.granularity);
  search.set('timezone', params.timezone || 'UTC');
  return `/admin/dashboard/overview?${search.toString()}`;
}

export function buildActivityQuery(params: {
  page: number;
  limit?: number;
  category: ActivityCategory;
}): string {
  const search = new URLSearchParams();
  search.set('page', String(Math.max(1, params.page)));
  search.set('limit', String(params.limit ?? 10));
  search.set('category', params.category);
  return `/admin/dashboard/activity?${search.toString()}`;
}
