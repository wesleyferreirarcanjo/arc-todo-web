import { describe, expect, it } from 'vitest';
import { brandMarkFaviconHref } from './brandMark';

const svgOf = (fill: string) =>
  decodeURIComponent(brandMarkFaviconHref(fill).slice('data:image/svg+xml,'.length));

describe('brandMarkFaviconHref', () => {
  it('paints the tile in the entity color', () => {
    expect(brandMarkFaviconHref('#4a5d9c').startsWith('data:image/svg+xml,')).toBe(true);
    expect(svgOf('#4a5d9c')).toContain('<path fill="#4a5d9c"');
  });

  it('switches the mark between light and dark ink', () => {
    const ink = (fill: string) => svgOf(fill).match(/<path fill="(#\w+)" fill-rule/)?.[1];
    expect(ink('#1b2230')).toBe('#eef1fa');
    expect(ink('#f3f5f9')).toBe('#17204a');
  });

  it('keeps the navy tile for an invalid color', () => {
    expect(svgOf('red')).toContain('<path fill="#17204a"');
  });
});
