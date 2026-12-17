import { Prisma } from '@prisma/client';

/** A tutor's teaching record as administrators see it. Counts only: no marks, notes or student details. */
export interface TutorPerformance {
  classes: { conducted: number; upcoming: number; completed: number; cancelled: number; total: number };
  evaluationsCompleted: number;
  reviews: { averageRating: number | null; reviewCount: number };
  availabilityRulesCount: number;
}

/**
 * One SQL expression (a json object) with a tutor's teaching counts, for a select list where `profileId` and `userId`
 * name the tutor. Classes, reviews and availability rules belong to the tutor profile (`live_classes.tutor_id`
 * references `tutor_profiles.id`); evaluations are recorded against the tutor's user id. Each part is one indexed
 * scan, and the whole is one statement: with one pooled connection, every extra statement is another round trip.
 */
export function tutorPerformanceSql(profileId: Prisma.Sql, userId: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`json_build_object(
    'classes', (select json_build_object(
        'completed', count(*) filter (where lc.status = 'COMPLETED'),
        'cancelled', count(*) filter (where lc.status = 'CANCELLED'),
        'upcoming', count(*) filter (where lc.status = 'SCHEDULED' and lc.scheduled_end_at > now()),
        'total', count(*))
      from live_classes lc where lc.tutor_id = ${profileId}),
    'evaluationsCompleted', (select count(*) from assignment_evaluations ae
      where ae.evaluator_id = ${userId} and ae.evaluation_status = 'PUBLISHED'),
    'reviews', (select json_build_object('averageRating', avg(tr.overall_rating)::float8, 'reviewCount', count(*))
      from tutor_reviews tr where tr.tutor_id = ${profileId} and tr.review_status = 'PUBLISHED'),
    'availabilityRulesCount', (select count(*) from tutor_availability_rules ar
      where ar.tutor_id = ${profileId} and ar.rule_status = 'ACTIVE'))`;
}

interface PerformanceJson {
  classes: { completed: number; cancelled: number; upcoming: number; total: number };
  evaluationsCompleted: number;
  reviews: { averageRating: number | null; reviewCount: number };
  availabilityRulesCount: number;
}

/** The API shape of `tutorPerformanceSql`'s json. A conducted class is a completed one. */
export function toTutorPerformance(json: PerformanceJson): TutorPerformance {
  const c = json.classes;
  return {
    classes: { conducted: c.completed, upcoming: c.upcoming, completed: c.completed, cancelled: c.cancelled, total: c.total },
    evaluationsCompleted: json.evaluationsCompleted,
    reviews: {
      averageRating: json.reviews.averageRating === null ? null : Number(json.reviews.averageRating),
      reviewCount: json.reviews.reviewCount,
    },
    availabilityRulesCount: json.availabilityRulesCount,
  };
}
