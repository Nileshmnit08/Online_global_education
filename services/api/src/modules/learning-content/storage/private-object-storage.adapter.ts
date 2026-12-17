import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'fs/promises';
import * as path from 'path';
import {
  InitiateUploadInput,
  PresignedUploadResult,
  ResourceType,
  SignedDownloadResult,
} from '../interfaces/learning-content.interfaces';

const ALLOWED_MIME_BY_TYPE: Record<ResourceType, string[]> = {
  VIDEO: ['video/mp4', 'video/webm', 'video/quicktime', 'application/x-mpegURL'],
  AUDIO: ['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm'],
  PDF: ['application/pdf'],
  SLIDES: [
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  WORKSHEET: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/csv',
  ],
  IMAGE: ['image/png', 'image/jpeg', 'image/webp'],
  REFERENCE_LINK: ['text/plain'],
  CODE_ARCHIVE: ['application/zip', 'application/x-zip-compressed', 'application/gzip'],
  DATASET: ['text/csv', 'application/json', 'application/zip'],
};

const MAX_BYTES_BY_TYPE: Record<ResourceType, number> = {
  VIDEO: 2 * 1024 * 1024 * 1024, // 2 GB
  AUDIO: 200 * 1024 * 1024, // 200 MB
  PDF: 50 * 1024 * 1024, // 50 MB
  SLIDES: 100 * 1024 * 1024, // 100 MB
  WORKSHEET: 50 * 1024 * 1024, // 50 MB
  IMAGE: 15 * 1024 * 1024, // 15 MB
  REFERENCE_LINK: 1024,
  CODE_ARCHIVE: 100 * 1024 * 1024, // 100 MB
  DATASET: 100 * 1024 * 1024, // 100 MB
};

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.html',
  '.htm',
  '.svg',
  '.php',
]);

@Injectable()
export class PrivateObjectStorageAdapter {
  private readonly signingSecret =
    // Never a published default: without a configured secret, links are signed with a throwaway one.
    process.env.STORAGE_SIGNING_SECRET || randomBytes(32).toString('hex');
  private readonly externalBaseUrl = process.env.PRIVATE_STORAGE_BASE_URL || '';
  private readonly storageRoot = path.resolve(
    process.env.PRIVATE_STORAGE_DIR || path.join(process.cwd(), '.storage', 'private'),
  );

  validateUploadRequest(input: InitiateUploadInput): void {
    if (input.resourceType === 'REFERENCE_LINK') {
      throw new BadRequestException('REFERENCE_LINK resources do not use binary file upload.');
    }

    const rawName = input.fileName.trim();
    if (!rawName || rawName.includes('..') || rawName.includes('/') || rawName.includes('\\') || rawName.includes('\0')) {
      throw new BadRequestException('Invalid filename.');
    }

    const lowerName = rawName.toLowerCase();
    const dotIndex = lowerName.lastIndexOf('.');
    const ext = dotIndex >= 0 ? lowerName.slice(dotIndex) : '';
    if (BLOCKED_EXTENSIONS.has(ext)) {
      throw new BadRequestException(`File extension ${ext} is prohibited for security reasons.`);
    }

    const allowedMimes = ALLOWED_MIME_BY_TYPE[input.resourceType] ?? [];
    if (!allowedMimes.includes(input.mimeType.trim())) {
      throw new BadRequestException(
        `MIME type ${input.mimeType} is not allowed for resource type ${input.resourceType}.`,
      );
    }

    const maxBytes = MAX_BYTES_BY_TYPE[input.resourceType] ?? 50 * 1024 * 1024;
    if (input.fileSizeBytes <= 0 || input.fileSizeBytes > maxBytes) {
      throw new BadRequestException(
        `File size ${input.fileSizeBytes} bytes exceeds allowed limit of ${maxBytes} bytes.`,
      );
    }
  }

  createPresignedUpload(input: InitiateUploadInput): PresignedUploadResult {
    this.validateUploadRequest(input);

    const safeFileName = input.fileName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 120);
    const uploadSessionId = randomUUID();
    const storageKey = `private/learning-resources/${input.ownerUserId}/${uploadSessionId}-${safeFileName}`;
    const expiresAtDate = new Date(Date.now() + 15 * 60 * 1000);
    const expiresEpoch = Math.floor(expiresAtDate.getTime() / 1000);
    const signature = this.signPath(`PUT:${storageKey}:${expiresEpoch}:${input.mimeType}`);
    const uploadUrl = this.externalBaseUrl
      ? `${this.externalBaseUrl}/upload/${encodeURIComponent(storageKey)}?expires=${expiresEpoch}&sig=${signature}`
      : `/api/v1/resources/upload/transfer?key=${encodeURIComponent(storageKey)}&expires=${expiresEpoch}&sig=${signature}`;

    return {
      uploadSessionId,
      storageKey,
      uploadUrl,
      expiresAt: expiresAtDate.toISOString(),
      requiredHeaders: {
        'Content-Type': input.mimeType,
        'x-amz-acl': 'private',
      },
    };
  }

  createSignedDownloadUrl(
    resourceId: string,
    storageKey: string,
    mimeType: string | null,
    scanStatus: string,
    ttlSeconds = 300,
  ): SignedDownloadResult {
    const expiresAtDate = new Date(Date.now() + ttlSeconds * 1000);
    const expiresEpoch = Math.floor(expiresAtDate.getTime() / 1000);
    const signature = this.signPath(`GET:${storageKey}:${expiresEpoch}`);
    const downloadUrl = this.externalBaseUrl
      ? `${this.externalBaseUrl}/download/${encodeURIComponent(storageKey)}?expires=${expiresEpoch}&sig=${signature}`
      : `/api/v1/resources/${resourceId}/download?expires=${expiresEpoch}&sig=${signature}`;

    return {
      resourceId,
      downloadUrl,
      expiresAt: expiresAtDate.toISOString(),
      mimeType,
      scanStatus,
    };
  }

  verifyUploadSignature(storageKey: string, expiresEpoch: number, signature: string, mimeType: string): void {
    if (!Number.isFinite(expiresEpoch) || expiresEpoch < Math.floor(Date.now() / 1000)) {
      throw new ForbiddenException('Upload URL has expired. Please initiate a new upload.');
    }
    const expected = this.signPath(`PUT:${storageKey}:${expiresEpoch}:${mimeType}`);
    if (!this.safeEqual(expected, signature)) {
      throw new ForbiddenException('Invalid upload signature.');
    }
  }

  verifyDownloadSignature(storageKey: string, expiresEpoch: number, signature: string): void {
    if (!Number.isFinite(expiresEpoch) || expiresEpoch < Math.floor(Date.now() / 1000)) {
      throw new ForbiddenException('Download link has expired. Refresh to get a new link.');
    }
    const expected = this.signPath(`GET:${storageKey}:${expiresEpoch}`);
    if (!this.safeEqual(expected, signature)) {
      throw new ForbiddenException('Invalid download signature.');
    }
  }

  validateFileSignature(buffer: Buffer, mimeType: string): void {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty.');
    }
    const mime = mimeType.trim().toLowerCase();
    const head = buffer.subarray(0, 16);
    if (mime === 'application/pdf' && !head.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new BadRequestException('File contents do not match PDF signature.');
    }
    if (mime === 'image/png' && !head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
      throw new BadRequestException('File contents do not match PNG signature.');
    }
    if (mime === 'image/jpeg' && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      throw new BadRequestException('File contents do not match JPEG signature.');
    }
    if (
      mime === 'image/webp' &&
      (!head.subarray(0, 4).equals(Buffer.from('RIFF')) || !head.subarray(8, 12).equals(Buffer.from('WEBP')))
    ) {
      throw new BadRequestException('File contents do not match WEBP signature.');
    }
    if (
      (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        mime === 'application/zip' ||
        mime === 'application/x-zip-compressed') &&
      !(head[0] === 0x50 && head[1] === 0x4b)
    ) {
      throw new BadRequestException('File contents do not match Office/ZIP archive signature.');
    }
    if (
      (mime === 'application/msword' || mime === 'application/vnd.ms-powerpoint') &&
      !head.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))
    ) {
      throw new BadRequestException('File contents do not match legacy Office document signature.');
    }
    if (
      (mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'audio/mp4') &&
      !head.subarray(4, 8).equals(Buffer.from('ftyp'))
    ) {
      throw new BadRequestException('File contents do not match MP4/QuickTime signature.');
    }
    if ((mime === 'video/webm' || mime === 'audio/webm') && !head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
      throw new BadRequestException('File contents do not match WebM signature.');
    }
    if (mime === 'audio/ogg' && !head.subarray(0, 4).equals(Buffer.from('OggS'))) {
      throw new BadRequestException('File contents do not match OGG signature.');
    }
    if (
      mime === 'audio/wav' &&
      (!head.subarray(0, 4).equals(Buffer.from('RIFF')) || !head.subarray(8, 12).equals(Buffer.from('WAVE')))
    ) {
      throw new BadRequestException('File contents do not match WAV signature.');
    }
    if (
      mime === 'audio/mpeg' &&
      !(head.subarray(0, 3).equals(Buffer.from('ID3')) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0))
    ) {
      throw new BadRequestException('File contents do not match MP3 signature.');
    }
  }

  async writeObject(
    storageKey: string,
    buffer: Buffer,
    mimeType: string,
  ): Promise<{ sizeBytes: number; checksumSha256: string }> {
    this.validateFileSignature(buffer, mimeType);
    const fullPath = this.resolveSafePath(storageKey);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, buffer);
    const checksumSha256 = createHash('sha256').update(buffer).digest('hex');
    return { sizeBytes: buffer.length, checksumSha256 };
  }

  async statAndHashObject(
    storageKey: string,
  ): Promise<{ sizeBytes: number; checksumSha256: string } | null> {
    try {
      const fullPath = this.resolveSafePath(storageKey);
      const info = await stat(fullPath);
      if (!info.isFile()) return null;
      const buf = await readFile(fullPath);
      const checksumSha256 = createHash('sha256').update(buf).digest('hex');
      return { sizeBytes: info.size, checksumSha256 };
    } catch {
      return null;
    }
  }

  async readObjectBuffer(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return readFile(fullPath);
  }

  async deleteObject(storageKey: string): Promise<void> {
    try {
      const fullPath = this.resolveSafePath(storageKey);
      await unlink(fullPath);
    } catch {
      // Ignore ENOENT when cleaning up already-removed objects.
    }
  }

  private resolveSafePath(storageKey: string): string {
    if (!storageKey || storageKey.includes('..') || storageKey.includes('\0')) {
      throw new BadRequestException('Invalid storage key.');
    }
    const resolved = path.resolve(this.storageRoot, storageKey);
    if (!resolved.startsWith(this.storageRoot + path.sep)) {
      throw new BadRequestException('Storage key resolves outside private root.');
    }
    return resolved;
  }

  private safeEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
  }

  validateSafeExternalUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new BadRequestException('Invalid external URL.');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new BadRequestException('External URLs must use https or http protocol.');
    }
    return parsed.toString();
  }

  sanitizeRichContentPayload(payload: Record<string, unknown>): Record<string, unknown> {
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (typeof value === 'string') {
        sanitized[key] = this.sanitizeText(value);
      } else if (Array.isArray(value)) {
        sanitized[key] = value.map((item) =>
          typeof item === 'string' ? this.sanitizeText(item) : item,
        );
      } else {
        sanitized[key] = value;
      }
    }
    if (typeof sanitized.url === 'string') {
      sanitized.url = this.validateSafeExternalUrl(sanitized.url);
    }
    return sanitized;
  }

  sanitizeText(value: string): string {
    return value
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/on\w+\s*=\s*(['"]).*?\1/gi, '')
      .replace(/javascript:/gi, '');
  }

  private signPath(payload: string): string {
    return createHmac('sha256', this.signingSecret).update(payload).digest('hex');
  }
}
