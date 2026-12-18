import { describe, expect, it } from 'vitest';
import { distinctProjectCount, hubCountLabel } from './hubCount';

describe('hubCountLabel', () => {
  it('pluralizes items and projects', () => {
    expect(hubCountLabel(4, 'diagram', 3)).toBe('4 diagrams in 3 projects');
    expect(hubCountLabel(1, 'map', 1)).toBe('1 map in 1 project');
    expect(hubCountLabel(2, 'name session')).toBe('2 name sessions');
    expect(hubCountLabel(1, 'site')).toBe('1 site');
  });

  it('counts each project once', () => {
    expect(distinctProjectCount([{ project: { id: 'a' } }, { project: { id: 'a' } }, { project: { id: 'b' } }])).toBe(2);
  });
});
