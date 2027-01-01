import { describe, expect, it } from 'vitest';
import { contrast, pageLook } from './look';

const blue = { background: '#FFFFFF', surface: '#F5F7FA', text: '#06111F', accent: '#0866D6', radius: 10 };

describe('the look of a discussion page', () => {
  it('uses the colors and corners of the design', () => {
    const { theme, tokens } = pageLook(blue, '#ff0000', 'dark');
    expect(theme).toBe('light');
    expect(tokens).toMatchObject({
      '--bg-page': '#FFFFFF', '--bg-panel': '#F5F7FA', '--text-primary': '#06111F', '--accent': '#0866D6', '--radius-control': '10px',
    });
  });

  it.each([
    ['a light design', blue],
    ['a dark one', { background: '#0B0D12', surface: '#161A22', text: '#F5F7FA', accent: '#B8F34A', radius: 0 }],
    ['one that shows only a page and a pale accent', { background: '#FFF8E7', surface: null, text: null, accent: '#FFE600', radius: null }],
    ['words too faint to read', { background: '#FFFFFF', surface: '#EEEEEE', text: '#BBBBBB', accent: '#00D084', radius: 4 }],
    ['a middle gray', { background: '#808080', surface: null, text: null, accent: '#808080', radius: 4 }],
  ])('stays readable with %s', (_, look) => {
    const { tokens: t } = pageLook(look, undefined, 'light');
    for (const ground of ['--bg-page', '--bg-panel']) {
      expect(contrast(t['--text-primary'], t[ground])).toBeGreaterThanOrEqual(4.4);
      expect(contrast(t['--text-muted'], t[ground])).toBeGreaterThanOrEqual(3.9);
    }
    expect(contrast(t['--link'], t['--bg-selected'])).toBeGreaterThanOrEqual(3.9);
    expect(contrast(t['--accent-contrast'], t['--accent'])).toBeGreaterThanOrEqual(3.9);
  });

  it('without a design takes a strong project color and leaves a gray one alone', () => {
    expect(pageLook(null, '#16a340', 'dark')).toMatchObject({ tokens: { '--accent': '#16a340' } });
    expect(pageLook(null, '#16a340', 'dark').theme).toBeUndefined();
    expect(pageLook(null, '#8778a3', 'dark').tokens).toEqual({});
  });
});
