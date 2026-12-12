// The API's three-step upload: ask for a signed address, send the file there, report completion.
import { api } from './api';
import { safeUrl } from './course';

interface Started {
  resource: { id: string };
  upload: { uploadUrl: string; requiredHeaders: Record<string, string> };
}

/** XMLHttpRequest because fetch cannot report upload progress. No API token goes to storage. */
function put(url: string, headers: Record<string, string>, file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Upload cancelled', 'AbortError'));
    const xhr = new XMLHttpRequest();
    const failed = () => reject(new Error('The file could not be uploaded to storage.'));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : failed());
    xhr.onerror = failed;
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.open('PUT', url);
    Object.entries(headers).forEach(([name, value]) => xhr.setRequestHeader(name, value));
    xhr.send(file);
  });
}

/** Returns the resource ID to attach. Completion is only reported once storage accepted the file. */
export async function uploadFile(
  file: File,
  { mimeType, resourceType }: { mimeType: string; resourceType: string },
  signal: AbortSignal,
  onProgress: (percent: number) => void,
) {
  const started = await api<Started>('/assignment-uploads/initiate', {
    method: 'POST',
    body: JSON.stringify({ title: file.name.slice(0, 255), fileName: file.name.slice(0, 255), mimeType, fileSizeBytes: file.size, resourceType }),
  });
  const url = safeUrl(started.upload.uploadUrl);
  if (!url) throw new Error('The server did not provide an upload address.');
  await put(url, started.upload.requiredHeaders, file, signal, onProgress);
  await api('/assignment-uploads/complete', { method: 'POST', body: JSON.stringify({ resourceId: started.resource.id }) });
  return started.resource.id;
}
