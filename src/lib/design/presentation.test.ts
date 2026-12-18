import { describe, expect, it } from 'vitest';
import type { DesignPresentationLink } from '../../types/design';
import { linkLabel, moveSlide, presentUrl } from './presentation';

describe('moveSlide', () => {
  it('moves one item and keeps the length', () => {
    expect(moveSlide(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveSlide(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('is a no-op out of range', () => {
    const list = ['a', 'b'];
    expect(moveSlide(list, -1, 0)).toBe(list);
    expect(moveSlide(list, 0, 2)).toBe(list);
    expect(moveSlide(list, 1, 1)).toBe(list);
  });
});

describe('linkLabel', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  const link = (patch: Partial<DesignPresentationLink>): DesignPresentationLink => ({
    id: 'l1',
    state: 'active',
    expires_at: '2026-12-25T12:00:00Z',
    allow_pdf: false,
    view_count: 0,
    last_viewed_at: null,
    created_at: '2026-12-18T10:00:00Z',
    ...patch,
  });

  it('describes an active link', () => {
    expect(linkLabel(link({ view_count: 3, last_viewed_at: '2026-12-18T10:00:00Z' }), now))
      .toBe('Active · expires 25 Dec · opened 3 times · last 2 hours ago');
  });

  it('says when a link was never or once opened', () => {
    expect(linkLabel(link({}), now)).toBe('Active · expires 25 Dec · not opened yet');
    expect(linkLabel(link({ view_count: 1, last_viewed_at: '2026-12-18T11:00:00Z' }), now))
      .toBe('Active · expires 25 Dec · opened once · last 1 hour ago');
  });

  it('describes expired, revoked and locked links', () => {
    expect(linkLabel(link({ state: 'expired', expires_at: '2026-12-10T12:00:00Z' }), now))
      .toBe('Expired 10 Dec · not opened yet');
    expect(linkLabel(link({ state: 'revoked' }), now)).toBe('Revoked · not opened yet');
    expect(linkLabel(link({ state: 'locked' }), now)).toBe('Locked · expires 25 Dec · not opened yet');
  });
});

it('presentUrl builds the outside address', () => {
  expect(presentUrl('abc')).toBe(`${location.origin}/p/abc`);
});
