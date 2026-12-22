import { describe, expect, it } from 'vitest';
import { readStarted } from '@/lib/upload';

const ok = {
  resource: { id: 'r1' },
  upload: { uploadUrl: 'https://x.supabase.co/storage/v1/object/upload/sign/b/p?token=t', method: 'PUT', requiredHeaders: { 'Content-Type': 'application/pdf' } },
};

describe('readStarted (the upload contract the API must satisfy)', () => {
  it('accepts a complete response', () => {
    expect(readStarted(ok)).toEqual({ url: ok.upload.uploadUrl, headers: { 'Content-Type': 'application/pdf' }, resourceId: 'r1' });
  });

  it('accepts a response without method or headers (older contract)', () => {
    expect(readStarted({ resource: { id: 'r1' }, upload: { uploadUrl: 'http://127.0.0.1:9/x' } })).toEqual({ url: 'http://127.0.0.1:9/x', headers: {}, resourceId: 'r1' });
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['no upload block', { resource: { id: 'r1' } }],
    ['no address', { ...ok, upload: { ...ok.upload, uploadUrl: undefined } }],
    ['an empty address', { ...ok, upload: { ...ok.upload, uploadUrl: '' } }],
    ['a relative address', { ...ok, upload: { ...ok.upload, uploadUrl: '/api/v1/resources/upload/transfer?key=x' } }],
    ['a javascript: address', { ...ok, upload: { ...ok.upload, uploadUrl: 'javascript:alert(1)' } }],
    ['a non-string address', { ...ok, upload: { ...ok.upload, uploadUrl: 42 } }],
    ['no resource id', { ...ok, resource: {} }],
    ['an empty resource id', { ...ok, resource: { id: '' } }],
    ['a method other than PUT', { ...ok, upload: { ...ok.upload, method: 'POST' } }],
    ['array headers', { ...ok, upload: { ...ok.upload, requiredHeaders: ['a'] } }],
    ['null headers', { ...ok, upload: { ...ok.upload, requiredHeaders: null } }],
    ['a non-string header value', { ...ok, upload: { ...ok.upload, requiredHeaders: { a: 1 } } }],
  ])('rejects %s', (_label, value) => {
    expect(readStarted(value)).toBeNull();
  });
});
