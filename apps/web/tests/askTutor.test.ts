import { describe, expect, it } from 'vitest';
import { attachmentProblem, clock, contextLine, listPath, readDraft, writeDraft } from '@/lib/askTutor';
import { dictationMessage } from '@/hooks/useDictation';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

describe('ask tutor helpers', () => {
  it('accepts a normal file and explains the refusals', () => {
    expect(attachmentProblem({ name: 'a.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
    expect(attachmentProblem({ name: 'a.exe', type: 'application/x-msdownload', size: 10 })).toMatch(/only PDF/);
    expect(attachmentProblem({ name: 'big.png', type: 'image/png', size: 11 * 1024 * 1024 })).toMatch(/larger than 10 MB/);
    expect(attachmentProblem({ name: 'e.png', type: 'image/png', size: 0 })).toMatch(/empty/);
  });
  it('describes where a question was asked', () => {
    expect(contextLine({ subject: { id: 's', name: 'Maths' }, course: null, chapter: { id: 'c', title: 'Algebra' }, topic: { id: 't', title: 'Linear' } })).toBe('Maths › Algebra › Linear');
    expect(contextLine({ subject: null, course: { id: 'c', title: 'Class 9' }, chapter: null, topic: null })).toBe('Class 9');
  });
  it('builds list paths with only the filters that are set', () => {
    expect(listPath('/x', {})).toBe('/x?page=1&pageSize=10');
    expect(listPath('/x', { status: 'NEW', page: 2, subjectId: 's1' })).toBe('/x?page=2&pageSize=10&status=NEW&subjectId=s1');
  });
  it('formats the recording clock', () => { expect(clock(65)).toBe('01:05'); });
  it('keeps a text draft per student and drops it when empty', () => {
    const s = memory();
    writeDraft('u1', s, { text: 'Why is x squared?', voice: true, language: 'hi-IN', tutorId: 't' });
    expect(readDraft('u1', s)).toMatchObject({ text: 'Why is x squared?', voice: true, language: 'hi-IN' });
    expect(readDraft('u2', s)).toBeNull();
    writeDraft('u1', s, { text: '   ', voice: false });
    expect(readDraft('u1', s)).toBeNull();
    expect(readDraft(undefined, s)).toBeNull();
  });
  it('ignores a damaged draft', () => {
    const s = memory();
    s.setItem('ask-tutor:draft:u1', '{not json');
    expect(readDraft('u1', s)).toBeNull();
  });
  it('never shows a raw browser error code', () => {
    for (const code of ['not-allowed', 'audio-capture', 'network', 'language-not-supported', 'weird']) expect(dictationMessage(code)).not.toContain(code === 'weird' ? 'weird' : '__');
    expect(dictationMessage('not-allowed')).toMatch(/microphone is blocked/);
    expect(dictationMessage('weird')).toMatch(/try again/);
  });
});
