import { describe, expect, it } from 'vitest';
import type { DesignNode } from '../../types/design';
import { nodeToCss, nodeToSvg } from './inspect';

const base = (over: Record<string, unknown> = {}): DesignNode =>
  ({
    id: 'n1',
    type: 'rect',
    name: 'Box',
    x: 10,
    y: 20,
    w: 120,
    h: 40,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fill: null,
    stroke: null,
    radius: 0,
    ...over,
  }) as unknown as DesignNode;

describe('nodeToCss', () => {
  it('writes a rectangle and skips default values', () => {
    const css = nodeToCss(
      base({
        fill: { color: '#1E40AF', opacity: 1 },
        radius: 8,
        stroke: { color: '#FFFFFF', width: 1, style: 'solid' },
      }),
      null,
    );
    for (const line of [
      'width: 120px;',
      'height: 40px;',
      'background: #1E40AF;',
      'border-radius: 8px;',
      'border: 1px solid #FFFFFF;',
    ]) {
      expect(css).toContain(line);
    }
    expect(css).not.toContain('opacity');
    expect(css).not.toContain('transform');
  });

  it('writes text properties', () => {
    const css = nodeToCss(
      base({
        type: 'text',
        text: {
          content: 'Hi',
          fontFamily: 'Figtree',
          fontSize: 16,
          fontWeight: 600,
          lineHeight: 1.4,
          letterSpacing: 0.5,
          align: 'center',
          color: '#112233',
          autoSize: 'width',
        },
      }),
      null,
    );
    for (const key of [
      'font-family: Figtree;',
      'font-size: 16px;',
      'font-weight: 600;',
      'line-height: 1.4;',
      'letter-spacing: 0.5px;',
      'color: #112233;',
      'text-align: center;',
    ]) {
      expect(css).toContain(key);
    }
  });

  it('writes a flex board and a fill child', () => {
    const layout = {
      type: 'flex',
      direction: 'row',
      wrap: false,
      gap: { row: 8, column: 8 },
      padding: [4, 4, 4, 4],
      alignItems: 'center',
      justifyContent: 'space-between',
      alignContent: 'start',
    };
    const board = base({ type: 'board', layout });
    const css = nodeToCss(board, null);
    for (const key of ['display: flex;', 'flex-direction: row;', 'gap: 8px;', 'padding: 4px;', 'align-items: center;', 'justify-content: space-between;']) {
      expect(css).toContain(key);
    }
    const child = base({ layoutItem: { sizingH: 'fill', sizingV: 'fixed', absolute: false } });
    expect(nodeToCss(child, board)).toContain('flex: 1 1 0;');
  });

  it('writes rotation and opacity only when set', () => {
    const css = nodeToCss(base({ rotation: 15, opacity: 0.5 }), null);
    expect(css).toContain('opacity: 0.5;');
    expect(css).toContain('transform: rotate(15deg);');
  });
});

describe('nodeToSvg', () => {
  it('wraps a path in an svg', () => {
    const svg = nodeToSvg(
      base({
        type: 'path',
        w: 50,
        h: 30,
        fill: { color: '#FF0000', opacity: 1 },
        path: { d: 'M0 0L50 30Z', closed: true, fillRule: 'nonzero' },
      }),
    );
    expect(svg).toContain('viewBox="0 0 50 30"');
    expect(svg).toContain('<path d="M0 0L50 30Z"');
  });

  it('is null for a rectangle', () => {
    expect(nodeToSvg(base())).toBeNull();
  });
});
