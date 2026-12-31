import { describe, expect, it } from 'vitest';
import { nameTaste } from './taste';

describe('nameTaste', () => {
  it('reads hearts, Like and Love as liked, and Pass as disliked', () => {
    expect(
      nameTaste([
        { name: 'Heart', favorited: true },
        { name: 'Like', reaction: 'liked' },
        { name: 'Love', reaction: 'loved' },
        { name: 'Pass', reaction: 'passed' },
        { name: 'Changed', favorited: true, reaction: 'passed' },
        { name: 'Unmarked' },
      ]),
    ).toEqual({ liked: ['Heart', 'Like', 'Love'], disliked: ['Pass', 'Changed'] });
  });
});
