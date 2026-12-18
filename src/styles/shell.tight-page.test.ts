import { describe, expect, it } from 'vitest';
import { readAppCss } from '../test/readAppCss';

const css = readAppCss();

function ruleBlock(selector: string): string {
  const needle = `\n${selector} {`;
  const start = css.indexOf(needle);
  expect(start).toBeGreaterThan(-1);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(start, close + 1);
}

describe('New shell work area', () => {
  it('insets one work area padding for every page (New · Board reference)', () => {
    const content = ruleBlock('.content-area');
    expect(content).toContain('padding: 1.75rem 1.5rem 1.5rem');
    expect(content).toContain('border-radius: var(--radius-blob)');
    expect(content).toContain('background: var(--bg-work)');
    expect(ruleBlock('.content-area.is-board-page')).not.toContain('padding');
    expect(css).not.toContain('\n.content-area.is-tight-page {');
  });

  it('puts the sidebar on the navy frame', () => {
    expect(ruleBlock('.app-shell')).toContain('background: var(--frame-bg)');
    expect(ruleBlock('.sidebar')).toContain('background: var(--frame-bg)');
  });

  it('tightens page-shell gap without replacing the board tasks-page override', () => {
    expect(ruleBlock('.content-area.is-tight-page .page-shell')).toContain('gap: 1rem');
    expect(ruleBlock('.content-area.is-board-page .tasks-page')).toContain('gap: 1rem');
  });

  it('keeps feature sheets on semantic tokens for the new primitives', () => {
    for (const selector of ['.icon-btn', '.badge', '.stat-tile', '.list-row', '.data-table']) {
      expect(ruleBlock(selector)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });
});
