import { useEffect, useRef } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import data from './branches.json?raw';

// Components v40 tips + v12 board tracks, local to each branch origin.
// Dots store center, radius and normalized translation, opacity and RGB tracks.
type Track = number[][];
type Pattern = { tip: string; dots: [number, number, number, Track, Track, Track][] };
const patterns: Record<string, Pattern> = JSON.parse(data);
export type Curve = { x: number; y: number; width: number; dy: number; muted: boolean };

export function phase(elapsed: number, reduced: boolean) {
  return reduced ? 0 : elapsed % 1500 / 1500;
}

function sample(track: Track, t: number, axis = 1, shift?: number) {
  const channel = (n: number) => shift === undefined ? n : (n >> shift) & 255;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1], b = track[i];
    if (t <= b[0]) {
      const from = channel(a[axis]);
      return from + (channel(b[axis]) - from) * (t - a[0]) / (b[0] - a[0]);
    }
  }
  return channel(track[track.length - 1][axis]);
}

export function Branch({ curves }: { curves: Curve[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const start = performance.now();
    const line = getComputedStyle(canvas).color;
    const paths = curves.map(curve => {
      const { width, dy } = curve;
      const trackWidth = width === 74 ? 72 : width;
      if (![72, 112, 152].includes(trackWidth) || !dy) return { ...curve, pattern: null };
      const key = Object.keys(patterns).filter(k => k.startsWith(trackWidth + ','))
        .sort((a,b) => Math.abs(+a.split(',')[1] - dy) - Math.abs(+b.split(',')[1] - dy))[0];
      const pattern = patterns[key];
      return { ...curve, pattern, tip: new Path2D(pattern.tip), rise: +key.split(',')[1] };
    });
    let frame = 0;
    function draw(now: number) {
      const elapsed = Math.max(0, now - start);
      const t = phase(elapsed, reduced);
      const { clientWidth: w, clientHeight: h } = canvas;
      if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
      if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      for (const path of paths) {
        const { x, y, width, dy, muted } = path;
        if (Math.min(x,x+width) > w || Math.max(x,x+width) < 0 || Math.min(y,y+dy) > h || Math.max(y,y+dy) < 0) continue;
        ctx!.save();
        ctx!.translate(x, y);
        // Cross-links to an already placed screen can run backwards or span columns.
        if (!path.pattern) {
          ctx!.globalAlpha = muted ? .4 : 1;
          ctx!.strokeStyle = line;
          ctx!.lineWidth = 3;
          ctx!.setLineDash([8, 6]);
          ctx!.lineDashOffset = -42 * t;
          ctx!.beginPath();
          ctx!.moveTo(0, 0);
          ctx!.bezierCurveTo(48, dy / 2, width - 48, dy / 2, width, dy);
          ctx!.stroke();
          ctx!.setLineDash([]);
          ctx!.beginPath();
          ctx!.moveTo(width - 8, dy - 6);
          ctx!.lineTo(width, dy);
          ctx!.lineTo(width - 8, dy + 6);
          ctx!.stroke();
          ctx!.restore();
          continue;
        }
        const { pattern, rise, tip } = path;
        ctx!.scale(width === 74 ? 74 / 72 : 1, dy / rise);
        ctx!.translate(0, Math.min(0,rise) - 10);
        ctx!.globalAlpha = muted ? .4 : 1;
        ctx!.fillStyle = line;
        ctx!.fill(tip);
        for (const [cx,cy,r,position,opacity,fill] of pattern.dots) {
          const alpha = sample(opacity, t);
          if (!alpha) continue;
          ctx!.globalAlpha = alpha * (muted ? .4 : 1);
          // arc-frontend-allow: colour sampled from the recorded animation track
          ctx!.fillStyle = 'rgb(' + [16,8,0].map(s => Math.round(sample(fill,t,1,s))).join(',') + ')';
          ctx!.beginPath();
          ctx!.arc(cx + sample(position,t), cy + sample(position,t,2), r, 0, Math.PI * 2);
          ctx!.fill();
        }
        ctx!.restore();
      }
      if (paths.length && !reduced && elapsed < 4500) frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      draw(performance.now());
    });
    observer.observe(canvas);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [curves, reduced]);
  return <canvas ref={ref} aria-hidden="true" />;
}
