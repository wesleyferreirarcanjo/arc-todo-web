import { expect, it } from 'vitest';
import { timeline } from './tutorial-scenes';
import { audible } from './tutorial-audio';

it('holds the last frame and shifts later cues after a single retake', () => {
  const clip = { startMs: 300, endMs: 1300, pauseMs: 100, script: 'Open the project.' };
  const scenes = [clip, clip, clip];
  const first = timeline(scenes, [900, 900, 900]);
  const next = timeline(scenes, [900, 2500, 900]);
  expect(first[0]).toEqual(next[0]);
  expect(next[2].start - first[2].start).toBe(1500);
  expect(next[1].captionEnd).toBe(next[1].start + 2500);
  expect(audible(new Float32Array(1000))).toBe(false);
  expect(audible(new Float32Array(1000).fill(.1))).toBe(true);
});
