import { describe, expect, it } from 'vitest';
import type { FlexLayout } from '../../types/design';
import { applyConstraints, layoutItemToCss, layoutToCss } from './layout';

const child = { x: 300, y: 10, w: 100, h: 40 };
const oldP = { w: 1440, h: 900 };
const newP = { w: 375, h: 900 };
const c = (h: 'left' | 'right' | 'left-right' | 'center' | 'scale') => ({ h, v: 'top' as const });

const rowFlex: FlexLayout = {
  type: 'flex',
  direction: 'row',
  wrap: false,
  gap: { row: 0, column: 16 },
  padding: [24, 24, 24, 24],
  alignItems: 'start',
  justifyContent: 'start',
  alignContent: 'start',
};

describe('applyConstraints', () => {
  it('keeps the right gap for right', () => {
    const r = applyConstraints(child, c('right'), oldP, newP);
    expect(r.x).toBe(-765);
    expect(r.w).toBe(100);
  });
  it('keeps both gaps for left-right and clamps width to 1', () => {
    const r = applyConstraints(child, c('left-right'), oldP, newP);
    expect(r.x).toBe(300);
    expect(r.w).toBe(1);
  });
  it('keeps the center offset for center', () => {
    expect(applyConstraints(child, c('center'), oldP, newP).x).toBe(-232.5);
  });
  it('scales for scale', () => {
    const r = applyConstraints(child, c('scale'), oldP, newP);
    expect(r.x).toBeCloseTo(78.125);
    expect(r.w).toBeCloseTo(26.0416667);
  });
  it('leaves left unchanged and handles the vertical axis', () => {
    expect(applyConstraints(child, c('left'), oldP, newP)).toEqual(child);
    const r = applyConstraints(child, { h: 'left', v: 'bottom' }, oldP, { w: 1440, h: 500 });
    expect(r.y).toBe(-390);
  });
});

describe('css mapping', () => {
  it('maps a flex layout', () => {
    expect(layoutToCss(rowFlex)).toEqual({
      display: 'flex',
      flexDirection: 'row',
      flexWrap: 'nowrap',
      rowGap: '0px',
      columnGap: '16px',
      padding: '24px 24px 24px 24px',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      alignContent: 'flex-start',
    });
  });
  it('fills the main axis of a row', () => {
    const css = layoutItemToCss({ sizingH: 'fill', sizingV: 'fixed', absolute: false }, rowFlex);
    expect(css.flex).toBe('1 1 0px');
    expect(css.minWidth).toBe(0);
  });
  it('stretches the cross axis and hugs', () => {
    const css = layoutItemToCss({ sizingH: 'hug', sizingV: 'fill', absolute: false }, rowFlex);
    expect(css.alignSelf).toBe('stretch');
    expect(css.width).toBe('fit-content');
  });
  it('places grid cells', () => {
    const grid = { type: 'grid' as const, columns: [{ kind: 'fr' as const, value: 1 }], rows: [{ kind: 'auto' as const, value: 1 }], gap: { row: 0, column: 0 }, padding: [0, 0, 0, 0] as [number, number, number, number], justifyItems: 'stretch' as const, alignItems: 'stretch' as const };
    const css = layoutItemToCss(
      { sizingH: 'fixed', sizingV: 'fixed', absolute: false, grid: { column: 2, row: 1, columnSpan: 2, rowSpan: 1 } },
      grid,
    );
    expect(css.gridColumn).toBe('2 / span 2');
    expect(css.gridRow).toBe('1 / span 1');
  });
});
