/**
 * Operations for the private student-submission bucket. Nothing here runs automatically.
 *
 *   npm run build && npm run storage:ensure-bucket     creates the PRIVATE bucket if it is missing
 *   npm run build && npm run storage:cleanup-uploads   removes uploads started but never completed (older than 24 h)
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (and DATABASE_URL for the clean-up). Prints no secrets.
 */
import { PrismaService } from '../database/prisma.service';
import { cleanupAbandonedSubmissionUploads } from '../modules/assignments/submission-upload.cleanup';
import { SUBMISSION_ALLOWED_MIME, SUBMISSION_MAX_BYTES } from '../modules/assignments/submission-upload.rules';
import { SupabaseObjectStorage } from '../modules/learning-content/storage/supabase-object-storage';

async function main(): Promise<void> {
  const command = process.argv[2];
  const objects = new SupabaseObjectStorage();
  if (!objects.isConfigured()) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
    process.exitCode = 2;
    return;
  }
  if (command === 'ensure-bucket') {
    const result = await objects.ensureBucket({ fileSizeLimit: SUBMISSION_MAX_BYTES, allowedMimeTypes: [...SUBMISSION_ALLOWED_MIME] });
    console.log(`Bucket "${objects.bucket}": ${result} (private).`);
  } else if (command === 'cleanup-uploads') {
    const prisma = new PrismaService();
    try {
      const { removed, failed } = await cleanupAbandonedSubmissionUploads(prisma, objects);
      console.log(`Removed ${removed} abandoned upload(s); ${failed} failed.`);
      if (failed) process.exitCode = 1;
    } finally {
      await prisma.$disconnect();
    }
  } else {
    console.error('Usage: submission-storage <ensure-bucket|cleanup-uploads>');
    process.exitCode = 2;
  }
}

void main();
