import { describe, expect, it } from 'vitest';
import { readAppCss } from '../../test/readAppCss';

const css = readAppCss();

function ruleBlock(selector: string): string {
  const needle = `\n${selector} {`;
  const start = css.indexOf(needle);
  expect(start).toBeGreaterThan(-1);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(start, close + 1);
}

describe('Names hub session row CSS (#arc-474)', () => {
  it('clips horizontal overflow on the list wrap', () => {
    const rule = ruleBlock('.names-session-list-wrap');
    expect(rule).toContain('overflow-x: hidden');
  });

  it('keeps session cards as cards on phones (New · Names 375)', () => {
    expect(css).not.toContain('@media (max-width: 640px) {\n  .names-session-list {');
  });

  it('gives the kebab a 2.75rem tap target', () => {
    const rule = ruleBlock('.names-session-kebab');
    expect(rule).toContain('width: 2.75rem');
    expect(rule).toContain('height: 2.75rem');
  });

  it('lets hub rows use the content width with even radius', () => {
    const wrap = ruleBlock('.names-session-list-wrap');
    expect(wrap).toContain('width: 100%');
    expect(wrap).not.toContain('48rem');
    expect(css).toMatch(/\.names-session-row \{[^}]*min-width: 0/);
  });

  it('places session cards in a multi-column grid on wide viewports', () => {
    const list = ruleBlock('.names-session-list');
    expect(list).toContain('auto-fill');
    expect(list).toContain('minmax');
  });

  it('does not turn the session title accent blue on hover', () => {
    expect(css).not.toContain(
      '.names-session-row:hover .names-session-row-title',
    );
  });

  it('shows the project as a dot before the title, not a rail', () => {
    expect(ruleBlock('.diagram-card-title::before,\n.names-session-row-title::before')).toContain(
      'background: var(--entity-accent',
    );
  });

  it('gives kebab menu items a 2.75rem tap target only on coarse pointers', () => {
    const rule = ruleBlock('.names-session-menu button');
    expect(rule).toContain('min-height: 2.35rem');
    expect(rule).not.toContain('min-height: 2.75rem');
    expect(css).toMatch(
      /@media \(hover: none\) \{\s*\.names-session-menu button \{[^}]*min-height: 2\.75rem/,
    );
  });

  it('lets the names hub use the full content width', () => {
    const rule = ruleBlock('.names-hub-page');
    expect(rule).toContain('width: 100%');
    expect(rule).not.toContain('86rem');
    expect(rule).not.toContain('48rem');
  });

  it('widens the names inspector instead of a 640px island', () => {
    const rule = ruleBlock('  .names-inspector-modal');
    expect(rule).toMatch(/min\(/);
    expect(rule).not.toContain('640px');
  });
});
