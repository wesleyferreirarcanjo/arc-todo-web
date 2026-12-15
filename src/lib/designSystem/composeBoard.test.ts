import { describe, expect, it } from 'vitest';
import type { DesignBoard, DesignSystem } from '../../types/designSystem';
import { composeBoard } from './composeBoard';

const design: DesignSystem = {
  id: 'd1',
  project_id: 'p1',
  title: 'Design',
  breakpoints: [375, 1440],
  tokens_css: ':root{--tok:1}',
  base_css: 'body{margin:0}',
  created_at: '',
  updated_at: '',
};

function board(partial: Partial<DesignBoard>): DesignBoard {
  return {
    id: partial.slug ?? 'b',
    kind: 'page',
    name: partial.slug ?? 'b',
    slug: 'b',
    sort_order: 0,
    status: 'live',
    task_id: null,
    updated_at: '',
    html: '',
    ...partial,
  };
}

const button = board({
  kind: 'component',
  slug: 'button',
  status: null,
  html: '<template data-variant="primary"><button class="b-primary">Go</button></template><template data-variant="ghost"><button class="b-ghost">Go</button></template>',
});

const opts = { width: 375, prototype: false };

describe('composeBoard', () => {
  const page = board({
    slug: 'home',
    html: '<arc-c name="button" variant="ghost"></arc-c><arc-c name="nope"></arc-c><a href="#page-next">Next</a>',
  });

  it('expands components and marks missing ones', () => {
    const out = composeBoard(design, page, [button], opts);
    expect(out).toContain('class="b-ghost"');
    expect(out).not.toContain('<arc-c name="button"');
    const doc = new DOMParser().parseFromString(out, 'text/html');
    const missing = doc.querySelector('.arc-c-missing');
    expect(missing?.textContent).toContain('Missing component: nope/');
  });

  it('uses the first template when variant is omitted', () => {
    const out = composeBoard(
      design,
      board({ slug: 'p', html: '<arc-c name="button"></arc-c>' }),
      [button],
      opts,
    );
    expect(out).toContain('class="b-primary"');
    expect(out).not.toContain('class="b-ghost"');
  });

  it('nests components and stops self-reference at depth 5', () => {
    const card = board({
      kind: 'component',
      slug: 'card',
      status: null,
      html: '<template data-variant="a"><div class="card"><arc-c name="button"></arc-c></div></template>',
    });
    const loop = board({
      kind: 'component',
      slug: 'loop',
      status: null,
      html: '<template data-variant="a"><i class="loop"></i><arc-c name="loop"></arc-c></template>',
    });
    const nested = composeBoard(
      design,
      board({ slug: 'p', html: '<arc-c name="card"></arc-c>' }),
      [button, card],
      opts,
    );
    expect(nested).toContain('class="card"');
    expect(nested).toContain('class="b-primary"');

    const out = composeBoard(
      design,
      board({ slug: 'p', html: '<arc-c name="loop"></arc-c>' }),
      [loop],
      opts,
    );
    expect(out).toContain('Component nesting too deep');
    expect(out.match(/class="loop"/g)?.length).toBe(5);
  });

  it('puts tokens before base css inside a head style', () => {
    const out = composeBoard(design, page, [button], opts);
    const doc = new DOMParser().parseFromString(out, 'text/html');
    const css = doc.head.querySelector('style')?.textContent ?? '';
    expect(css.indexOf('--tok')).toBeGreaterThanOrEqual(0);
    expect(css.indexOf('--tok')).toBeLessThan(css.indexOf('margin:0'));
  });

  it('sets the viewport width and reports height', () => {
    const out = composeBoard(design, page, [button], { width: 768, prototype: false });
    expect(out).toContain('<meta name="viewport" content="width=768">');
    expect(out).toContain('arc-ds-height');
  });

  it('wires page links only in prototype mode', () => {
    const proto = composeBoard(design, page, [button], { width: 375, prototype: true });
    expect(proto).toContain('arc-ds-navigate');
    expect(proto).toContain('#page-');
    const plain = composeBoard(design, page, [button], opts);
    expect(plain).not.toContain('arc-ds-navigate');
  });

  it('renders every variant of a component board', () => {
    const out = composeBoard(design, button, [button], opts);
    expect(out).toContain('class="b-primary"');
    expect(out).toContain('class="b-ghost"');
  });
});
