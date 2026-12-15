import { describe, expect, it } from 'vitest';
import { resizeRect, snap } from './geometry';

describe('snap', () => {
  const target = { x: 100, y: 500, w: 50, h: 50 };

  it('aligns a left edge 3 screen px away at zoom 1', () => {
    const r = snap({ x: 97, y: 0, w: 20, h: 20 }, [target], 4, 1);
    expect(r.dx).toBe(3);
    expect(r.guides.some((g) => g.axis === 'x' && g.pos === 100)).toBe(true);
  });

  it('does not snap 5 screen px away', () => {
    const r = snap({ x: 95, y: 0, w: 20, h: 20 }, [target], 4, 1);
    expect(r.dx).toBe(0);
  });

  it('halves the world threshold at zoom 2', () => {
    expect(snap({ x: 97, y: 0, w: 20, h: 20 }, [target], 4, 2).dx).toBe(0);
    expect(snap({ x: 99, y: 0, w: 20, h: 20 }, [target], 4, 2).dx).toBe(1);
  });
});

describe('resizeRect', () => {
  const rect = { x: 10, y: 10, w: 200, h: 100 };

  it('keeps the ratio from the se handle', () => {
    const r = resizeRect(rect, 'se', 100, 5, true);
    expect(r.w / r.h).toBeCloseTo(2);
    expect(r.x).toBe(10);
    expect(r.y).toBe(10);
  });

  it('moves x and y from the nw handle', () => {
    const r = resizeRect(rect, 'nw', -20, -10, false);
    expect(r).toEqual({ x: -10, y: 0, w: 220, h: 110 });
  });

  it('never goes below 1 wide', () => {
    expect(resizeRect(rect, 'e', -500, 0, false).w).toBe(1);
    expect(resizeRect(rect, 'w', 500, 0, false).w).toBe(1);
  });
});
