import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { SupabaseObjectStorage } from '../learning-content/storage/supabase-object-storage';
import { ABANDONED_AFTER_MS } from './submission-upload.rules';

/**
 * Removes student uploads that were started but never completed or attached: the storage object (if any) and the
 * pending resource row. Anything attached to a submission is left alone. Run by `npm run storage:cleanup-uploads`;
 * it is safe to repeat and to run while students are uploading (only entries older than a day are touched).
 */
export async function cleanupAbandonedSubmissionUploads(
  prisma: PrismaService,
  objects: SupabaseObjectStorage,
  now: Date = new Date(),
  olderThanMs: number = ABANDONED_AFTER_MS,
): Promise<{ removed: number; failed: number }> {
  const before = new Date(now.getTime() - olderThanMs);
  const rows = await prisma.$queryRaw<{ id: string; storage_key: string }[]>(Prisma.sql`
    select lr.id::text, lr.storage_key
      from learning_resources lr
     where lr.storage_key like 'submissions/%'
       and lr.status = 'DRAFT'
       and lr.scan_status in ('PENDING', 'FAILED')
       and lr.created_at < ${before}
       and not exists (select 1 from assignment_submission_files f where f.resource_id = lr.id)`);

  let removed = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await objects.deleteObject(row.storage_key);
      // Re-checked in the statement itself, so a file attached a moment ago is never deleted.
      const gone = await prisma.$executeRaw(Prisma.sql`
        delete from learning_resources lr
         where lr.id = ${row.id}::uuid
           and not exists (select 1 from assignment_submission_files f where f.resource_id = lr.id)`);
      removed += gone;
    } catch {
      failed += 1;
    }
  }
  return { removed, failed };
}
