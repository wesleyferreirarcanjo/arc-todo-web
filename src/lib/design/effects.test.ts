import { describe, expect, it } from 'vitest';
import type { DesignTextRun } from '../../types/design';
import { withBlur } from '../../components/design/StyleFields';
import { effectCss, richTextCss, runsOf, transformCss, withContent, withTextStyle } from './effects';
import { fontFromFileName } from './fonts';
import { createNode, DEFAULT_TEXT } from './nodeDefaults';

const runs: DesignTextRun[] = [{ text: 'Hello ' }, { text: 'big', italic: true, color: '#FF0000' }, { text: ' world' }];
const text = { ...DEFAULT_TEXT, content: 'Hello big world', runs };

describe('text parts', () => {
  it('draws parts only while they spell the content', () => {
    expect(runsOf(text)).toBe(runs);
    expect(runsOf({ ...text, content: 'Other' })).toBeNull();
  });

  it('keeps the styling of parts when the content is edited', () => {
    const parts = (content: string) => withContent(text, content).runs!.map((r) => r.text);
    expect(parts('Hello bigger world')).toEqual(['Hello ', 'bigger', ' world']);
    expect(parts('Hello world')).toEqual(['Hello ', 'world']);
    expect(parts('Hello big world!')).toEqual(['Hello ', 'big', ' world!']);
    expect(parts('Bye')).toEqual(['Bye']);
    for (const c of ['', 'x', 'Hello', 'Hello big', 'big world', 'Hello big big world', 'Say Hello big world']) {
      expect(parts(c).join('')).toBe(c);
    }
  });

  it('lets a style of the whole layer replace the style of its parts', () => {
    const next = withTextStyle(text, { color: '#00FF00' });
    expect(next.runs![1]).toEqual({ text: 'big', italic: true });
    expect(withTextStyle(next, { italic: true }).runs).toBeUndefined();
  });
});

describe('effects', () => {
  it('draws known effects and drops anything that could load or inject', () => {
    const node = createNode('rect', { blend: 'multiply', filter: 'blur(4px) saturate(1.5)', clipPath: 'circle(50% at 50% 50%)' });
    expect(effectCss(node)).toMatchObject({ mixBlendMode: 'multiply', filter: 'blur(4px) saturate(1.5)', clipPath: 'circle(50% at 50% 50%)' });
    for (const bad of ['url(#x)', 'blur(var(--a))', 'none; color: red', 'image-set(a)']) {
      expect(effectCss(createNode('rect', { filter: bad, clipPath: bad }))).toMatchObject({ filter: undefined, clipPath: undefined });
    }
  });

  it('uses the full transform before the rotation', () => {
    expect(transformCss({ rotation: 10 })).toBe('rotate(10deg)');
    expect(transformCss({ rotation: 10, matrix: [1, 0, 0.2, 1] })).toBe('matrix(1, 0, 0.2, 1, 0, 0)');
  });

  it('paints letters with a gradient', () => {
    expect(richTextCss(DEFAULT_TEXT, 'linear-gradient(red, blue)')).toMatchObject({ backgroundClip: 'text', color: 'transparent' });
    expect(richTextCss(DEFAULT_TEXT, 'url(x)')).not.toHaveProperty('backgroundClip');
  });

  it('changes one blur and keeps other filters', () => {
    expect(withBlur('blur(2px) saturate(1.5)', 6)).toBe('blur(6px) saturate(1.5)');
    expect(withBlur('blur(2px)', 0)).toBeUndefined();
  });
});

it('reads a font from its file name', () => {
  expect(fontFromFileName('Inter-SemiBoldItalic.woff2')).toEqual({ family: 'Inter', weight: '600', style: 'italic' });
  expect(fontFromFileName('OpenSans-Regular.ttf')).toEqual({ family: 'Open Sans', weight: '400', style: 'normal' });
  expect(fontFromFileName('Fraunces-VariableFont_wght.ttf')).toEqual({ family: 'Fraunces', weight: '100 900', style: 'normal' });
  expect(fontFromFileName('Lora.woff2')).toEqual({ family: 'Lora', weight: '400', style: 'normal' });
});
