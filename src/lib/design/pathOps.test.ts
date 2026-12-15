import { describe, expect, it } from 'vitest';
import { createNode } from './nodeDefaults';
import {
  computeBoolean,
  flattenNode,
  insertPoint,
  parsePath,
  pathBounds,
  removePoint,
  serializePath,
  shapeToPathData,
  togglePointType,
} from './pathOps';

const rect = (x: number, y: number, w: number, h: number) => createNode('rect', { x, y, w, h });

describe('pathOps', () => {
  it('unions two overlapping rectangles', () => {
    const r = computeBoolean('union', [rect(0, 0, 100, 100), rect(50, 0, 100, 100)]);
    expect(r.bounds).toEqual({ x: 0, y: 0, w: 150, h: 100 });
  });

  it('keeps a hole when an ellipse is cut out of a rectangle', () => {
    const r = computeBoolean('difference', [rect(0, 0, 100, 100), createNode('ellipse', { x: 25, y: 25, w: 50, h: 50 })]);
    expect(parsePath(r.d)).toHaveLength(2);
  });

  it('returns an empty result without throwing when nothing overlaps', () => {
    const r = computeBoolean('intersection', [rect(0, 0, 10, 10), rect(100, 100, 10, 10)]);
    expect(r.d).toBe('');
    expect(r.bounds).toEqual({ x: 0, y: 0, w: 110, h: 110 });
  });

  it('flattens an ellipse into a path with the same bounds', () => {
    const e = createNode('ellipse', { x: 10, y: 20, w: 80, h: 40 });
    const flat = flattenNode(e)!;
    expect(flat.type).toBe('path');
    expect(flat.x).toBeCloseTo(10);
    expect(flat.y).toBeCloseTo(20);
    expect(flat.w).toBeCloseTo(80);
    expect(flat.h).toBeCloseTo(40);
  });

  it('bakes rotation into a flattened rectangle', () => {
    const flat = flattenNode(createNode('rect', { x: 0, y: 0, w: 100, h: 10, rotation: 90 }))!;
    expect(flat.rotation).toBe(0);
    expect(flat.w).toBeCloseTo(10);
    expect(flat.h).toBeCloseTo(100);
  });

  it('round-trips insert then remove of a point', () => {
    const d = 'M0 0 C10 0 20 10 30 10 L30 40 Z';
    const inserted = insertPoint(d, 0, 0.5);
    expect(parsePath(inserted)[0].pts).toHaveLength(4);
    expect(pathBounds(removePoint(inserted, 1))).toEqual(pathBounds(d));
  });

  it('toggles a point between corner and curve', () => {
    const d = 'M0 0 L50 0 L50 50 L0 50 Z';
    const curved = togglePointType(d, 1);
    expect(curved).toContain('C');
    expect(togglePointType(curved, 1)).toBe(serializePath(parsePath(d)));
  });

  it('draws a rounded rectangle outline', () => {
    const d = shapeToPathData(createNode('rect', { x: 0, y: 0, w: 100, h: 100, radius: 20 }));
    expect(parsePath(d)[0].pts).toHaveLength(8);
  });
});
