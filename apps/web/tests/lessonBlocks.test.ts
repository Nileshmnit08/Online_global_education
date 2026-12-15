import { describe, expect, it } from 'vitest';
import { blockForSave, blocksLink, blocksText, isWebUrl, setBlock, type LessonBlock } from '../src/lib/course-content';

const block = (blockType: string, contentPayload: Record<string, unknown>, sequenceNumber = 1): LessonBlock => ({ blockType, title: null, contentPayload, sequenceNumber, isRequired: false });

describe('lesson content blocks', () => {
  it('reads the text and link blocks', () => {
    const blocks = [block('TEXT', { text: 'Hello' }), block('EXTERNAL_LINK', { url: 'https://example.test/a' }, 2)];
    expect(blocksText(blocks)).toBe('Hello');
    expect(blocksLink(blocks)).toBe('https://example.test/a');
    expect(blocksText([])).toBe('');
  });

  it('only http(s) addresses are links', () => {
    expect(isWebUrl('https://example.test')).toBe(true);
    expect(isWebUrl('http://example.test/x')).toBe(true);
    expect(isWebUrl('javascript:alert(1)')).toBe(false);
    expect(isWebUrl('data:text/html,hi')).toBe(false);
    expect(isWebUrl('not a url')).toBe(false);
  });

  it('adding text keeps other blocks, puts text first and renumbers', () => {
    const video = block('VIDEO', { url: 'https://v.test' });
    const next = setBlock([video], 'TEXT', { text: 'Intro' });
    expect(next.map((b) => b.blockType)).toEqual(['TEXT', 'VIDEO']);
    expect(next.map((b) => b.sequenceNumber)).toEqual([1, 2]);
  });

  it('editing text keeps its other payload fields; clearing removes only that block', () => {
    const blocks = [block('TEXT', { text: 'a', format: 'plain' }), block('PDF', { name: 'x' }, 2)];
    const edited = setBlock(blocks, 'TEXT', { text: 'b' });
    expect(edited[0].contentPayload).toEqual({ text: 'b', format: 'plain' });
    const cleared = setBlock(blocks, 'TEXT', null);
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toMatchObject({ blockType: 'PDF', sequenceNumber: 1 });
  });

  it('a link can be added and removed', () => {
    const withLink = setBlock([], 'EXTERNAL_LINK', { url: 'https://example.test' });
    expect(withLink).toHaveLength(1);
    expect(setBlock(withLink, 'EXTERNAL_LINK', null)).toEqual([]);
  });

  it('save payloads carry no ids and no null title', () => {
    const saved = blockForSave({ ...block('TEXT', { text: 'a' }), id: 'b1', lessonId: 'l1' } as LessonBlock);
    expect(saved).toEqual({ blockType: 'TEXT', contentPayload: { text: 'a' }, sequenceNumber: 1, isRequired: false });
  });
});
