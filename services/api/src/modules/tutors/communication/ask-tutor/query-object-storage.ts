import { Injectable } from '@nestjs/common';
import { SupabaseObjectStorage } from '../../../learning-content/storage/supabase-object-storage';

/**
 * Private bucket for the files attached to learning questions. The same adapter as assignment submissions (service key
 * stays on the server, signed URLs only, nothing public), pointed at its own bucket so the two can have different
 * limits and cleanup. Create it with `STORAGE_BUCKET=student-tutor-queries`; see the report.
 */
export const QUERY_BUCKET_DEFAULT = 'student-tutor-queries';

@Injectable()
export class QueryObjectStorage extends SupabaseObjectStorage {
  override get bucket(): string {
    return process.env.QUERY_STORAGE_BUCKET || QUERY_BUCKET_DEFAULT;
  }
}

/** Do the first bytes of a file fit the type it claims? The four types a question may carry. */
export function signatureMatches(head: Buffer, mimeType: string): boolean {
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  switch (mimeType) {
    case 'application/pdf': return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case 'image/jpeg': return starts(0xff, 0xd8, 0xff);
    case 'image/png': return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/webp': return starts(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50; // RIFF....WEBP
    default: return false;
  }
}
