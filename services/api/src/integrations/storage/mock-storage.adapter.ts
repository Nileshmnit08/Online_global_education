import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  StorageProviderInterface,
  StoredFileObject,
} from './storage-provider.interface';

const ALLOWED_SIGNATURES: Record<string, (buf: Buffer) => boolean> = {
  'image/jpeg': (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) =>
    b.length >= 12 &&
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/pdf': (b) =>
    b.length >= 4 && b.subarray(0, 4).toString('ascii') === '%PDF',
};

@Injectable()
export class MockStorageAdapter implements StorageProviderInterface {
  public readonly objects = new Map<string, { buffer: Buffer; mimeType: string; isPrivate: boolean }>();

  async uploadValidatedFile(input: {
    userId: string;
    folder: 'profile-photos' | 'documents';
    buffer: Buffer;
    mimeType: string;
    isPrivate: boolean;
    maxSizeBytes: number;
  }): Promise<StoredFileObject> {
    if (input.buffer.length === 0 || input.buffer.length > input.maxSizeBytes) {
      throw new BadRequestException(
        `File size must be between 1 byte and ${input.maxSizeBytes} bytes`,
      );
    }

    const validator = ALLOWED_SIGNATURES[input.mimeType];
    if (!validator || !validator(input.buffer)) {
      throw new BadRequestException(
        'Unsupported file type or invalid file signature',
      );
    }

    const fileId = randomUUID();
    const ext = input.mimeType.split('/')[1] ?? 'bin';
    const storageKey = `${input.folder}/${input.userId}/${fileId}.${ext}`;
    this.objects.set(storageKey, {
      buffer: input.buffer,
      mimeType: input.mimeType,
      isPrivate: input.isPrivate,
    });

    return {
      fileId,
      storageKey,
      mimeType: input.mimeType,
      sizeBytes: input.buffer.length,
      isPrivate: input.isPrivate,
    };
  }

  async deleteFile(storageKey: string): Promise<void> {
    this.objects.delete(storageKey);
  }

  async getSignedUrl(storageKey: string, ttlSeconds = 300): Promise<string> {
    return `https://cdn.local.example.com/${storageKey}?expiresIn=${ttlSeconds}`;
  }
}
