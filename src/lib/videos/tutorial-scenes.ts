import { buildCameraTrack, sampleTrack } from './camera';
import { computeLayout, drawFrame } from './render';
import { createInitialEditState, DEFAULT_FRAME } from './timeline';

interface Interval {
  startMs: number;
  endMs: number;
  pauseMs?: number;
}
interface Point { x: number; y: number }
export interface Scene extends Interval {
  id: string;
  script: string;
  audioRef?: string;
  visualRef: string;
  redacted?: boolean;
  voice?: { voice: string };
  focus?: Point & {atMs: number};
  nodes?: Point[];
  labels: string[];
}

export function timeline(scenes: Interval[], speechMs: number[]) {
  let position = 0;
  return scenes.map((s,i) => {
    const start = position;
    position += Math.max(s.endMs - s.startMs, speechMs[i]) + (s.pauseMs ?? 0);
    return {start, end:position, captionEnd:start + speechMs[i]};
  });
}

export function painter(canvas: HTMLCanvasElement, scene: Scene, visual: HTMLVideoElement | ImageBitmap,
                        brand: string, duration: number, reduced: boolean) {
  const ctx = canvas.getContext('2d')!;
  const sourceW = visual instanceof HTMLVideoElement ? visual.videoWidth : visual.width;
  const sourceH = visual instanceof HTMLVideoElement ? visual.videoHeight : visual.height;
  const state = createInitialEditState(duration, {...DEFAULT_FRAME, paddingPct:0, shadow:0, cornerRadiusPx:0,
    background:{kind:'solid',color:'black'}});
  const layout = computeLayout(state.frame, sourceW, sourceH, canvas.width, canvas.height - 150);
  layout.content.y += 48;
  const points = scene.nodes ?? (scene.focus ? [scene.focus] : []);
  const offset = (scene.focus?.atMs ?? scene.startMs) - scene.startMs;
  const step = duration / points.length;
  if (!reduced && scene.focus) state.zooms = [{
    id:'0', clipId:state.clips[0].id, scale:1.4, focus:scene.focus, followCursor:false, origin:'manual',
    sourceStartMs:Math.max(0,offset-600),
    sourceEndMs:Math.min(duration,offset+1500),
  }];
  state.cursor.scale = 2;
  const track = buildCameraTrack(state,null);
  ctx.fillStyle = 'white';
  ctx.font = '30px system-ui';
  let line = '';
  const lines: string[] = [];
  for (const char of scene.script) {
    if (ctx.measureText(line + char).width > canvas.width - 80) {
      const split = line.lastIndexOf(' ') > line.length / 2 ? line.lastIndexOf(' ') + 1 : line.length;
      lines.push(line.slice(0,split));
      line = line.slice(split);
    }
    line += char;
  }
  lines.push(line);
  return (elapsed: number, caption: boolean) => {
    const idx = Math.min(points.length-1, Math.floor(elapsed / step));
    const point = points[idx];
    const visible = scene.focus && elapsed >= offset-400 && elapsed <= offset+1200;
    drawFrame(ctx,{video:visual,sourceW,sourceH,state,camera:sampleTrack(track,elapsed),
      cursorXY:visible ? new Float32Array([point.x,point.y]) : null,background:null},layout);
    if (scene.nodes) {
      // Diagram coordinates may land on text. Point from outside the label.
      const { content } = layout;
      const x = Math.max(20, Math.min(canvas.width-20, content.x + point.x*content.w));
      const y = content.y + point.y*content.h;
      const side = y < 110 ? 1 : -1;
      ctx.save();
      if (!reduced) ctx.globalAlpha = Math.min(1, .65 + (elapsed - idx*step)/400);
      ctx.beginPath();
      ctx.moveTo(x, y + side*28);
      ctx.lineTo(x-16, y + side*50);
      ctx.lineTo(x+16, y + side*50);
      ctx.closePath();
      ctx.strokeStyle = 'black';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'white';
    ctx.font = '600 22px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(brand,24,32,360);
    ctx.textAlign = 'right';
    if (scene.nodes) ctx.fillText(scene.labels[idx],canvas.width-24,32,canvas.width-440);
    if (caption) {
      ctx.textAlign = 'center';
      const size = Math.min(30,Math.floor(90/lines.length));
      ctx.font = size + 'px system-ui';
      lines.forEach((text,i) => ctx.fillText(text.trim(),canvas.width/2,canvas.height-50 + (i-(lines.length-1)/2)*size + 8));
    }
  };
}
