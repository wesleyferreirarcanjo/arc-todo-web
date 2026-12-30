import { expect, it } from 'vitest';
import { describeGap, diffChapter, exportReadiness, formatSourceItem, groupChaptersByAudience, splitParagraphs } from './manualView';

const prose = (text: string) => ({ title: 'Title', text, example: 'Example' });
const chapter = (audience: string, status = 'approved', locale = 'en') => ({
  audience, status, locale, id: audience, title: audience, gaps: [],
});

it('collapses unchanged paragraphs and isolates edits despite Windows line breaks', () => {
  const start = 'One\r\n\r\nTwo\r\n\r\nThree\n\nFour\n \nFive\n\n';
  const diff = diffChapter(prose(start + 'Before'), prose(start + 'After'));
  expect(diff).toMatchObject({ unchangedCount: 5, changedCount: 1, exampleChanged: false });
  expect(diff.blocks.map(b => b.kind)).toEqual(['unchanged', 'removed', 'added']);
  expect(diff.blocks[1].text).toBe('Before');
  expect(diff.blocks[2].text).toBe('After');
  expect(splitParagraphs('  First\nline\n\nSecond  ')).toEqual(['First\nline', 'Second']);
});

it('aligns inserted and deleted paragraphs and includes changes to the title and example', () => {
  const original = prose('First\n\nSecond\n\nThird');
  const current = { ...prose('New\n\nFirst\n\nThird'), title: 'Changed', example: 'Updated' };
  const diff = diffChapter(original, current);
  expect(diff).toMatchObject({ unchangedCount: 2, changedCount: 2, exampleChanged: true });
  expect(diff.blocks.filter(b => b.kind === 'removed').map(b => b.text)).toEqual(['Title', 'Second', 'Example']);
  expect(diff.blocks.filter(b => b.kind === 'added').map(b => b.text)).toEqual(['Changed', 'New', 'Updated']);
});

it('requires one approved chapter per requested audience in the selected language', () => {
  const chapters = [chapter('developer'), chapter('owner'), ...Array.from({ length: 19 }, () => chapter('user')),
    chapter('user', 'needs-review'), chapter('user', 'draft', 'pt-BR')];
  expect(exportReadiness(chapters, 'en', 'all')).toMatchObject({ canExport: true, approvedCount: 21, omittedCount: 1 });
  expect(exportReadiness(chapters.slice(-2), 'en', 'all')).toMatchObject({ canExport: false, blockingAudiences: ['user'] });
  expect(exportReadiness(chapters, 'pt-BR', 'user')).toMatchObject({ canExport: false, omittedCount: 1 });
  expect(exportReadiness([], 'en', 'all').canExport).toBe(false);
  expect(groupChaptersByAudience(chapters).map(g => g.audience)).toEqual(['user', 'owner', 'developer']);
});

it('explains missing proof and links only Product records', () => {
  expect(describeGap('Recorded steps')).toMatchObject({ actionRoute: 'workflows', detail: expect.stringMatching(/record/i) });
  expect(describeGap('Product source').actionRoute).toBe('product');
  expect(describeGap('Versioned diagram').detail).toMatch(/diagram/);
  expect(describeGap('asset:missing').raw).toBe('asset:missing');
  expect(formatSourceItem('product:project-roles', '/product/arc')).toEqual({
    label: 'Project roles', href: '/product/arc?id=project-roles',
  });
  expect(formatSourceItem('api/main.ts@abc', '/product/arc')).toEqual({ label: 'api/main.ts@abc' });
});
