export interface StoredFileObject {
  fileId: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  isPrivate: boolean;
}

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface StorageProviderInterface {
  uploadValidatedFile(input: {
    userId: string;
    folder: 'profile-photos' | 'documents';
    buffer: Buffer;
    mimeType: string;
    isPrivate: boolean;
    maxSizeBytes: number;
  }): Promise<StoredFileObject>;

  deleteFile(storageKey: string): Promise<void>;
  getSignedUrl(storageKey: string, ttlSeconds?: number): Promise<string>;
}
