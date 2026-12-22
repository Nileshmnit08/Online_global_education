// A student's attachment upload, in three steps (EDU-ASSIGNMENT-UPLOAD-URL-FIX-001):
//   1. ask the API for a signed address on private storage,
//   2. PUT the file straight to that address (it never passes through the API),
//   3. ask the API to verify the stored file and register it. Only then is the file reported as uploaded.
import { ApiError, api } from './api';
import { safeUrl } from './course';

export const PREPARE_FAILED = "We couldn't prepare your file for upload. Please try again.";
export const STORAGE_FAILED = "Your file couldn't be uploaded. Please check your connection and try again.";
export const CONFIRM_FAILED = "We couldn't confirm your file. Please try again.";

/** Generous enough for a 50 MB file on a slow connection, short enough not to hang forever. */
export const STORAGE_TIMEOUT_MS = 10 * 60_000;
/** The API reports 409 until the stored file is visible; a short, bounded wait covers that gap. */
const CONFIRM_ATTEMPTS = 3;
const CONFIRM_DELAY_MS = 1_000;

interface Started {
  resource: { id: string };
  upload: { uploadUrl: string; method?: string; requiredHeaders?: Record<string, string> };
}

export interface UploadTarget {
  url: string;
  headers: Record<string, string>;
  resourceId: string;
}

/** The response is checked field by field: anything missing or odd is a failure, never a half-working upload. */
export function readStarted(started: unknown): UploadTarget | null {
  const s = started as Partial<Started> | null | undefined;
  const id = s?.resource?.id;
  const url = safeUrl(s?.upload?.uploadUrl);
  if (typeof id !== 'string' || !id || !url) return null;
  if (s?.upload?.method !== undefined && s.upload.method !== 'PUT') return null;
  const raw = s?.upload?.requiredHeaders;
  const headers: Record<string, string> = {};
  if (raw !== undefined) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    for (const [name, value] of Object.entries(raw)) {
      if (typeof value !== 'string') return null;
      headers[name] = value;
    }
  }
  return { url, headers, resourceId: id };
}

/** XMLHttpRequest because fetch cannot report upload progress. The File is streamed by the browser, not read into memory. */
function put(target: UploadTarget, file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'));
    const xhr = new XMLHttpRequest();
    const failed = () => reject(new Error(STORAGE_FAILED));
    const cancel = () => xhr.abort();
    const done = () => signal.removeEventListener('abort', cancel);
    xhr.timeout = STORAGE_TIMEOUT_MS;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (done(), xhr.status >= 200 && xhr.status < 300 ? resolve() : failed());
    xhr.onerror = () => (done(), failed());
    xhr.ontimeout = () => (done(), failed());
    xhr.onabort = () => (done(), reject(new DOMException('Upload cancelled', 'AbortError')));
    signal.addEventListener('abort', cancel, { once: true });
    // No API token is sent: the signed address is the credential.
    xhr.open('PUT', target.url);
    Object.entries(target.headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
    xhr.send(file);
  });
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(new DOMException('Upload cancelled', 'AbortError'))), { once: true });
  });

const cancelled = (error: unknown) => (error instanceof DOMException && error.name === 'AbortError') || (error instanceof ApiError && error.code === 'ABORTED');

/** Returns the resource ID to attach. Completion is only reported once storage holds the file and the API verified it. */
export async function uploadFile(
  file: File,
  { mimeType, resourceType, assignmentId }: { mimeType: string; resourceType: string; assignmentId: string },
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  let target: UploadTarget | null;
  try {
    target = readStarted(
      await api<Started>('/assignment-uploads/initiate', {
        method: 'POST',
        signal,
        body: JSON.stringify({ assignmentId, title: file.name.slice(0, 255), fileName: file.name.slice(0, 255), mimeType, fileSizeBytes: file.size, resourceType }),
      }),
    );
  } catch (error) {
    if (cancelled(error)) throw error;
    throw new Error(PREPARE_FAILED);
  }
  if (!target) throw new Error(PREPARE_FAILED);

  await put(target, file, signal, onProgress);

  for (let attempt = 1; ; attempt++) {
    try {
      await api('/assignment-uploads/complete', { method: 'POST', signal, body: JSON.stringify({ resourceId: target.resourceId }) });
      return target.resourceId;
    } catch (error) {
      if (cancelled(error)) throw error;
      const notYet = error instanceof ApiError && (error.status === 409 || error.status >= 500 || error.code === 'NETWORK');
      if (!notYet || attempt >= CONFIRM_ATTEMPTS) throw new Error(CONFIRM_FAILED);
      await wait(CONFIRM_DELAY_MS * attempt, signal);
    }
  }
}
