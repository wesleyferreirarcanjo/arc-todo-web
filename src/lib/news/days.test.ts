import { describe, expect, it } from 'vitest';
import { dayLabel } from './days';

describe('dayLabel', () => {
  const now = new Date(2027, 0, 1, 9, 0);

  it.each([
    [new Date(2027, 0, 1, 0, 0), 'Today'],
    [new Date(2027, 0, 1, 23, 59), 'Today'],
    [new Date(2026, 11, 31, 23, 59), 'Yesterday'],
    [new Date(2026, 11, 30, 12, 0), 'December 30, 2026'],
  ])('names %s', (date, label) => expect(dayLabel(date, now)).toBe(label));

  it('leaves out the year of today', () => {
    expect(dayLabel(new Date(2027, 2, 3), new Date(2027, 4, 1))).toBe('March 3');
  });
});
