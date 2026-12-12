'use client';

import { Camera, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { useRemovePhoto, useUploadPhoto } from '@/hooks/account';
import { validatePhotoFile } from '@/lib/account';
import { reducePhoto, toBase64 } from '@/lib/image';
import { Avatar } from './StudentProfileCard';

type Stage = { kind: 'idle' } | { kind: 'chosen'; blob: Blob; preview: string; name: string } | { kind: 'preparing' };

/**
 * Pick, preview and save a profile photo. The browser checks type, extension and size first, then
 * reduces the image to fit the API's request limit; the API checks the file signature again.
 * The platform cannot return a stored photo yet, so the avatar keeps showing initials.
 */
export function ProfilePhotoUpload({ name, hasPhoto }: { name: string; hasPhoto: boolean }) {
  const [stage, setStage] = useState<Stage>({ kind: 'idle' });
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadPhoto();
  const remove = useRemovePhoto();
  const preview = stage.kind === 'chosen' ? stage.preview : null;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem('');
    setDone('');
    const invalid = validatePhotoFile(file);
    if (invalid) return setProblem(invalid);
    setStage({ kind: 'preparing' });
    const blob = await reducePhoto(file);
    if (!blob) {
      setStage({ kind: 'idle' });
      return setProblem('That image could not be read or made small enough. Try a different photo.');
    }
    setStage({ kind: 'chosen', blob, preview: URL.createObjectURL(blob), name: file.name });
  };

  const save = async () => {
    if (stage.kind !== 'chosen' || upload.isPending) return;
    setProblem('');
    try {
      await upload.mutateAsync({ mimeType: 'image/jpeg', contentBase64: await toBase64(stage.blob) });
      setDone('Your photo was saved to your account.');
      setStage({ kind: 'idle' });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The photo could not be saved.');
    }
  };

  const clear = async () => {
    setProblem('');
    setDone('');
    try {
      await remove.mutateAsync(undefined as never);
      setDone('Your photo was removed.');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The photo could not be removed.');
    }
  };

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <Avatar name={name} src={preview} size="lg" />
      <div className="min-w-0 flex-1 space-y-3">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose a profile photo" tabIndex={-1}
          onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => input.current?.click()} disabled={upload.isPending || stage.kind === 'preparing'}><Camera className="size-4" aria-hidden />{hasPhoto ? 'Change photo' : 'Choose photo'}</Button>
          {stage.kind === 'chosen' && <Button onClick={() => void save()} busy={upload.isPending}>{upload.isPending ? 'Saving photo…' : 'Save photo'}</Button>}
          {stage.kind === 'chosen' && !upload.isPending && <Button variant="outline" onClick={() => setStage({ kind: 'idle' })}>Cancel</Button>}
          {hasPhoto && stage.kind === 'idle' && <Button variant="outline" onClick={() => void clear()} busy={remove.isPending}><Trash2 className="size-4" aria-hidden />Remove photo</Button>}
        </div>
        {stage.kind === 'preparing' && <p role="status" className="text-sm text-slate-600">Preparing your photo…</p>}
        {stage.kind === 'chosen' && <p className="text-xs text-slate-600">{stage.name} · reduced to {Math.round(stage.blob.size / 1024)} KB. This is a preview; nothing is saved until you press Save photo.</p>}
        {problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}
        {done && <p role="status" className="text-sm font-semibold text-emerald-700">{done}</p>}
        <p className="text-xs text-slate-500">JPEG, PNG or WebP, under 5 MB. {hasPhoto ? 'A photo is saved on your account, but the platform cannot show it back yet, so initials are shown.' : 'The platform cannot show saved photos back yet, so initials are shown after you leave this page.'}</p>
      </div>
    </div>
  );
}
