import { expect, it, vi } from 'vitest';
import { painter, timeline } from './tutorial-scenes';
import { audible } from './tutorial-audio';

it('keeps the entire diagram visible as focus changes nodes', () => {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const drawImage = vi.fn();
  const ctx = new Proxy({ canvas, drawImage }, {
    get: (target, prop) => Reflect.get(target, prop) ?? (() => undefined),
  });
  canvas.getContext = () => ctx as unknown as CanvasRenderingContext2D;
  const image = { width: 1200, height: 540 } as ImageBitmap;
  const paint = painter(canvas, {
    id:'request', startMs:0, endMs:3000, script:'', visualRef:'asset:diagram',
    nodes:[{x:.1,y:.5},{x:.9,y:.5}], labels:['Browser','Server'],
  }, image, 'Arc', 3000, false);
  for (const time of [750,2250]) {
    paint(time,false);
    expect(drawImage.mock.lastCall?.slice(1,5)).toEqual([0,0,1200,540]);
  }
});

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
