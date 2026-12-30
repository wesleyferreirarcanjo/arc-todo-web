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

describe('board columns never paint a scrollbar', () => {
  it('does not make a desktop column its own vertical scrollport', () => {
    const rule = ruleBlock('.content-area.is-board-page .board-column');
    expect(rule).toContain('overflow: visible');
    expect(rule).not.toContain('overflow-y: auto');
    expect(rule).toContain('height: auto');
  });

  it('lets the desktop board use page scroll instead of a nested Y port', () => {
    const board = ruleBlock('.content-area.is-board-page .task-board');
    expect(board).toContain('height: auto');
    expect(board).toContain('min-height: 100%');

    const scroller = ruleBlock('.task-board-scroll');
    expect(scroller).toContain('overflow-x: auto');
    expect(scroller).toContain('overflow-y: clip');
    expect(scroller).not.toContain('overflow-y: auto');
    expect(scroller).not.toContain('overscroll-behavior: contain');
    expect(scroller).not.toContain('scrollbar-width: none');
    expect(scroller).not.toContain('scroll-behavior: smooth');

    const boardPageScroll = ruleBlock('.content-area.is-board-page .task-board-scroll');
    expect(boardPageScroll).toContain('flex: none');
    expect(boardPageScroll).toContain('min-height: auto');

    const tasksPage = ruleBlock('.content-area.is-board-page .tasks-page');
    expect(tasksPage).toContain('min-height: auto');
    expect(tasksPage).not.toContain('min-height: 0');
  });

  it('reserves room for whole words in verification tabs at phone widths', () => {
    const tab = '.mobile-bottom-app-bar-surface [data-verification] .board-status-tab';
    expect(ruleBlock(tab)).toContain('flex-basis: min-content');
    expect(ruleBlock(tab)).toContain('min-width: var(--touch-target)');
    expect(ruleBlock(tab + '-label')).toContain('overflow-wrap: break-word');
  });

  it('lets the tabbed board use page scroll instead of a nested Y port', () => {
    const mobile = ruleBlock('.task-board-scroll.is-mobile-tabbed');
    expect(mobile).toContain('overflow-y: clip');
    expect(mobile).toContain('overflow-x: hidden');
    expect(mobile).toContain('flex: none');
    expect(mobile).not.toContain('overflow-y: auto');
    expect(mobile).not.toContain('overscroll-behavior: contain');
    expect(mobile).not.toContain('scrollbar-width: none');
    expect(css).not.toContain('.task-board-scroll.is-mobile-tabbed::-webkit-scrollbar');
    expect(css).not.toContain('.app-shell:has(.content-area.is-board-page)');
  });

  it('does not let scatter-light overlay become a wheel scrollport', () => {
    const overlay = ruleBlock('.task-card-scatter-lights');
    expect(overlay).toContain('overflow: clip');
    expect(overlay).toContain('pointer-events: none');
    expect(overlay).not.toContain('overflow: hidden');
    expect(overlay).not.toContain('overflow: visible');
  });

  it('clips scatter cards without creating a second scrollport', () => {
    const card = ruleBlock('.task-card.has-accent.has-scatter-lights');
    expect(card).toContain('overflow: clip');
    expect(card).not.toContain('overflow: hidden');
    expect(card).not.toContain('overflow: visible');
  });

  it('lets a scatter-card action tooltip escape the card edge', () => {
    const actionHover = ruleBlock(
      '.task-card.has-accent.has-scatter-lights:has(\n    .task-card-action-btn:is(:hover, :focus-visible)\n  )',
    );
    expect(actionHover).toContain('overflow: visible');
  });

  it('keeps scatter-card lights on hover and flees in layout percentages', () => {
    expect(css).toContain(':not(.has-scatter-lights)');
    expect(css).toContain('--scatter-flee');
    expect(css).toContain('(var(--sx) - var(--scatter-mx)) * 0.78 * var(--scatter-flee)');
    expect(css).not.toContain('mask-image: radial-gradient(');
  });

  it('ramps scatter intensity from To Do through QA, then locks Done', () => {
    const todo = ruleBlock('.task-card.has-accent.has-scatter-lights');
    const inProgress = ruleBlock(
      '.task-card.has-accent.has-scatter-lights.is-in-progress-stage',
    );
    const devTest = ruleBlock('.task-card.has-accent.has-scatter-lights.is-dev-test-stage');
    const qaTest = ruleBlock('.task-card.has-accent.has-scatter-lights.is-qa-test-stage');
    const done = ruleBlock('.task-card.has-accent.has-scatter-lights.is-done-stage');
    expect(todo).toContain('--scatter-light-opacity: 0.15');
    expect(inProgress).toContain('--scatter-light-opacity: 0.24');
    expect(devTest).toContain('--scatter-light-opacity: 0.32');
    expect(qaTest).toContain('--scatter-light-opacity: 0.4');
    expect(done).toContain('--scatter-flee-cap: 0');
    expect(done).toContain('overflow: visible');
    expect(css).toContain('--scatter-flee: var(--scatter-flee-cap, 1)');
    expect(ruleBlock('.task-card.has-accent.has-scatter-lights.is-qa-stage')).toContain(
      'overflow: visible',
    );
  });

  it('keeps the Done check circular with light emanating from the icon', () => {
    const hold = ruleBlock('.task-card-done-hold');
    expect(hold).toContain('border-radius: 50%');
    expect(hold).toContain('overflow: visible');
    expect(hold).not.toContain('box-shadow: none');
    expect(css).toContain('width: 3.35rem');
    expect(css).not.toContain('width: 9.2rem');
    expect(ruleBlock('.task-card-qa-progress-well')).toContain('inset: 0.38rem');
    expect(css).not.toContain('.task-card-done-hold .task-card-qa-progress-well');
    const detached = ruleBlock('.task-card.is-subtask.is-detached-subtask');
    expect(detached).toContain('padding: 0.75rem 0.875rem');
    expect(detached).not.toContain('3.5rem');
  });
});
