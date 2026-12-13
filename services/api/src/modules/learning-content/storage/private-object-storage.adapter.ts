import { BadRequestException, Injectable } from '@nestjs/common';
import { createHmac, randomBytes, randomUUID } from 'crypto';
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
  private readonly storageBaseUrl =
    process.env.PRIVATE_STORAGE_BASE_URL || 'https://storage.private.edu-platform.internal';

  validateUploadRequest(input: InitiateUploadInput): void {
    if (input.resourceType === 'REFERENCE_LINK') {
      throw new BadRequestException('REFERENCE_LINK resources do not use binary file upload.');
    }

    const lowerName = input.fileName.trim().toLowerCase();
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

    return {
      uploadSessionId,
      storageKey,
      uploadUrl: `${this.storageBaseUrl}/upload/${encodeURIComponent(storageKey)}?expires=${expiresEpoch}&sig=${signature}`,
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

    return {
      resourceId,
      downloadUrl: `${this.storageBaseUrl}/download/${encodeURIComponent(storageKey)}?expires=${expiresEpoch}&sig=${signature}`,
      expiresAt: expiresAtDate.toISOString(),
      mimeType,
      scanStatus,
    };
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
