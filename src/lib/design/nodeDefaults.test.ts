import { describe, expect, it } from 'vitest';
import { FONT_FAMILIES, fontStack } from './nodeDefaults';

describe('fontStack', () => {
  it('uses the chosen family and falls back to Figtree for an unknown one', () => {
    for (const f of FONT_FAMILIES) expect(fontStack(f.value)).toBe(`'design ${f.value}', ${f.stack}`);
    expect(fontStack('Switzer')).toContain("'Switzer'");
    expect(fontStack('IBM Plex Mono')).toContain("'IBM Plex Mono'");
    expect(fontStack('Nope')).toBe(`'design Nope', 'Nope', ${FONT_FAMILIES[0].stack}`);
  });
});
