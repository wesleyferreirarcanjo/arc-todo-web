import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { checkBoardMotion, resolveTiming, motionLength, MOTION_MAX_ITERATIONS, MOTION_MAX_MS } from '../../lib/design/motion';
import { exportMotion, type MotionExportFormat } from '../../lib/design/motionExport';
import { newId } from '../../lib/design/nodeDefaults';
import type {
  DesignMotion, DesignMotionPreset, DesignNode, MotionCurve, MotionKeyframe, MotionProperty, MotionTrack, MotionTriggerKind, MotionValue,
} from '../../types/design';
import { Button } from '../Button';
import { Select } from '../Select';
import { NumField } from './PropertiesPanel';
import { useMotionPlayer } from './useMotionPlayer';
import '../../styles/design-preview.css';

type Starter = { label: string; easing?: MotionCurve; duration: number; tracks: [MotionProperty, MotionValue, MotionValue][] };

/** Starting points; every generated key stays editable. */
export const MOTION_STARTERS: Record<string, Starter> = {
  fade: { label: 'Fade', duration: 300, tracks: [['opacity', 0, 1]] },
  slide: { label: 'Slide', duration: 400, easing: 'ease-out', tracks: [['translate', [0, 24], [0, 0]], ['opacity', 0, 1]] },
  scale: { label: 'Scale', duration: 300, easing: 'ease-out', tracks: [['scale', 0.9, 1], ['opacity', 0, 1]] },
  bounce: { label: 'Bounce', duration: 800, easing: { type: 'spring', stiffness: 170, damping: 10, mass: 1 }, tracks: [['translate', [0, -24], [0, 0]]] },
};
const TRIGGERS: MotionTriggerKind[] = ['load', 'click', 'hover', 'focus', 'press', 'after'];
const CURVES = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'spring'];
const PROPERTY_LABEL: Record<MotionProperty, string> = {
  opacity: 'Opacity', translate: 'Move', scale: 'Scale', rotate: 'Rotate', fill: 'Color', visible: 'Visible',
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function names(board: DesignNode): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (n: DesignNode) => { out.set(n.id, n.name); n.children?.forEach(walk); };
  walk(board);
  return out;
}

/** New motion from a starter on the given layers, staggered in selection order. */
export function starterMotion(kind: string, targets: string[]): DesignMotion {
  const s = MOTION_STARTERS[kind];
  return {
    id: newId(), name: s.label, trigger: { kind: 'load' }, duration: s.duration, easing: s.easing,
    stagger: targets.length > 1 ? 80 : 0,
    tracks: targets.flatMap((targetId) => s.tracks.map(([property, from, to]) => ({
      id: newId(), targetId, property, keyframes: [{ offset: 0, value: from }, { offset: 1, value: to }],
    }))),
  };
}

function KeyValue({ track, keyframe, onCommit }: { track: MotionTrack; keyframe: MotionKeyframe; onCommit: (v: MotionValue) => void }) {
  const v = keyframe.value;
  if (track.property === 'visible') {
    return <label className="design-check"><input type="checkbox" checked={v === true} onChange={(e) => onCommit(e.target.checked)} />Visible</label>;
  }
  if (track.property === 'fill') {
    return <div className="design-field"><label>Color<input type="color" className="design-color" value={String(v)}
      onChange={(e) => onCommit(e.target.value.toUpperCase())} /></label></div>;
  }
  if (track.property === 'translate') {
    const [x, y] = v as [number, number];
    return <div className="design-grid-2">
      <NumField label="Move X" value={x} suffix="px" onCommit={(n) => onCommit([n, y])} />
      <NumField label="Move Y" value={y} suffix="px" onCommit={(n) => onCommit([x, n])} />
    </div>;
  }
  const limits = track.property === 'opacity' ? { min: 0, max: 1 } : track.property === 'scale' ? { min: 0 } : {};
  return <NumField label={PROPERTY_LABEL[track.property]} value={v as number} suffix={track.property === 'rotate' ? '°' : undefined} {...limits} onCommit={onCommit} />;
}

type Props = {
  /** Board that owns the motion (selected board or the board around the selection). */
  board: DesignNode;
  selection: string[];
  presets?: DesignMotionPreset[];
  onChange: (motion: DesignMotion[]) => void;
  onSelect: (ids: string[]) => void;
};

export function MotionTimeline({ board, selection, presets = [], onChange, onSelect }: Props) {
  const list = useMemo(() => board.motion ?? [], [board.motion]);
  const [motionId, setMotionId] = useState<string | undefined>(list[0]?.id);
  const [keyRef, setKeyRef] = useState<{ track: string; index: number } | null>(null);
  const [time, setTime] = useState(0);
  const [drag, setDrag] = useState<{ track: string; index: number; offset: number } | null>(null);
  const [format, setFormat] = useState<MotionExportFormat>('css');
  const [copied, setCopied] = useState(false);
  const sectionRef = useRef<HTMLDetailsElement>(null);
  const canvasRef = useRef<HTMLElement | null>(null);
  const laneRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => { canvasRef.current = sectionRef.current?.parentElement?.querySelector<HTMLElement>('.design-canvas') ?? null; });
  const doc = useMemo(() => ({ schema: 1 as const, nodes: [board] }), [board]);
  const player = useMotionPlayer(canvasRef, doc, presets);
  const { stop } = player;
  useEffect(() => stop, [stop, board.id]);

  const motion = list.find((m) => m.id === motionId) ?? list[0];
  const timing = motion ? resolveTiming(motion, presets) : null;
  const total = motion && timing ? motionLength(motion, timing) : 0;
  const layerNames = useMemo(() => names(board), [board]);
  const problems = useMemo(() => checkBoardMotion(board, presets), [board, presets]);
  const targets = selection.filter((id) => id !== board.id && layerNames.has(id));
  const write = (fn: (m: DesignMotion) => DesignMotion) => motion && onChange(list.map((m) => (m.id === motion.id ? fn(structuredClone(m)) : m)));
  const writeTrack = (trackId: string, fn: (t: MotionTrack) => MotionTrack) => write((m) => ({ ...m, tracks: m.tracks.map((t) => (t.id === trackId ? fn(t) : t)) }));
  const selectedTrack = motion?.tracks.find((t) => t.id === keyRef?.track);
  const selectedKey = selectedTrack?.keyframes[keyRef!.index];
  const ms = (offset: number) => Math.round(offset * (timing?.duration ?? 0));

  function scrub(next: number) {
    setTime(next);
    if (motion) player.seek({ motionId: motion.id }, next);
  }
  function moveKey(trackId: string, index: number, offset: number) {
    writeTrack(trackId, (t) => {
      const keys = t.keyframes;
      const lo = index > 0 ? keys[index - 1].offset + 0.001 : 0;
      const hi = index < keys.length - 1 ? keys[index + 1].offset - 0.001 : 1;
      return { ...t, keyframes: keys.map((k, i) => (i === index ? { ...k, offset: Math.min(hi, Math.max(lo, offset)) } : k)) };
    });
  }
  function keyKeys(e: KeyboardEvent, track: MotionTrack, index: number) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || !timing) return;
    e.preventDefault();
    const stepMs = (e.shiftKey ? 100 : 10) * (e.key === 'ArrowRight' ? 1 : -1);
    moveKey(track.id, index, track.keyframes[index].offset + stepMs / timing.duration);
  }
  function startDrag(e: PointerEvent<HTMLButtonElement>, track: MotionTrack, index: number) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setKeyRef({ track: track.id, index });
    setDrag({ track: track.id, index, offset: track.keyframes[index].offset });
  }
  function dragTo(e: PointerEvent) {
    const lane = laneRef.current?.getBoundingClientRect();
    if (!drag || !lane?.width) return;
    setDrag({ ...drag, offset: Math.min(1, Math.max(0, (e.clientX - lane.left) / lane.width)) });
  }
  function endDrag() {
    if (drag) moveKey(drag.track, drag.index, drag.offset);
    setDrag(null);
  }
  function addKeyAtPlayhead(track: MotionTrack) {
    if (!timing) return;
    const offset = Math.min(1, Math.max(0, (time - (timing.delay ?? 0)) / timing.duration));
    if (track.keyframes.some((k) => Math.abs(k.offset - offset) < 0.001)) return;
    const nearest = [...track.keyframes].sort((a, b) => Math.abs(a.offset - offset) - Math.abs(b.offset - offset))[0];
    const keyframes = [...track.keyframes, { offset, value: structuredClone(nearest.value) }].sort((a, b) => a.offset - b.offset);
    writeTrack(track.id, (t) => ({ ...t, keyframes }));
    setKeyRef({ track: track.id, index: keyframes.findIndex((k) => k.offset === offset) });
  }
  const exported = motion ? exportMotion(board, motion.id, format, presets) : null;

  return (
    <details ref={sectionRef} className="design-timeline" open onToggle={(e) => { if (!e.currentTarget.open) player.stop(); }}>
      <summary>Motion · {board.name}</summary>
      <div className="design-timeline-bar">
        {list.length > 0 && <Select aria-label="Motion" value={motion?.id ?? ''} options={list.map((m) => ({ value: m.id, label: m.name }))}
          onChange={(id) => { setMotionId(id); setKeyRef(null); player.stop(); }} />}
        <Select aria-label="Add motion" value="" placeholder="Add motion"
          options={Object.entries(MOTION_STARTERS).map(([value, s]) => ({ value, label: s.label }))}
          onChange={(kind) => {
            const m = starterMotion(kind, targets.length ? targets : (board.children ?? []).map((c) => c.id));
            onChange([...list, m]);
            setMotionId(m.id);
          }} />
        {motion && <>
          <Button size="sm" variant="secondary" onClick={() => {
            if (player.state === 'playing') player.pause();
            else if (player.state === 'paused' && time < total) player.resume();
            else player.fire({ motionId: motion.id });
          }}>{player.state === 'playing' ? 'Pause' : 'Play'}</Button>
          <Button size="sm" variant="secondary" onClick={() => player.fire({ motionId: motion.id })}>Replay</Button>
          <label className="design-timeline-time">
            <span className="sr-only">Playhead</span>
            <input type="range" min={0} max={Math.max(1, total)} step={10} value={Math.min(time, total)}
              aria-valuetext={`${Math.round(time)} ms`} onChange={(e) => scrub(Number(e.target.value))} />
            <output>{Math.round(Math.min(time, total))} ms</output>
          </label>
          <Button size="sm" variant="danger" onClick={() => { onChange(list.filter((m) => m.id !== motion.id)); setKeyRef(null); player.stop(); }}>
            Delete motion
          </Button>
        </>}
      </div>
      {!motion && <p className="design-hint">Select layers, then add a motion.</p>}
      {motion && timing && <div className="design-timeline-body">
        <div className="design-timeline-tracks" onPointerMove={dragTo} onPointerUp={endDrag}
          onKeyDown={(e) => { if (e.key === 'Escape' && drag) { setDrag(null); e.stopPropagation(); } }}>
          {motion.tracks.map((track) => (
            <div key={track.id} className="design-timeline-row" aria-current={selection.includes(track.targetId) || undefined}>
              <button type="button" className="design-timeline-label" onClick={() => onSelect([track.targetId])}>
                {layerNames.get(track.targetId) ?? 'Missing layer'} · {PROPERTY_LABEL[track.property]}
              </button>
              <div className="design-timeline-lane" ref={(el) => { if (el) laneRef.current = el; }}>
                {track.keyframes.map((k, i) => {
                  const offset = drag?.track === track.id && drag.index === i ? drag.offset : k.offset;
                  return <button key={i} type="button" className="design-timeline-key" style={{ left: `${offset * 100}%` }}
                    aria-pressed={keyRef?.track === track.id && keyRef.index === i}
                    aria-label={`${PROPERTY_LABEL[track.property]} key at ${ms(offset)} ms`}
                    onClick={() => setKeyRef({ track: track.id, index: i })}
                    onPointerDown={(e) => startDrag(e, track, i)} onKeyDown={(e) => keyKeys(e, track, i)} />;
                })}
                <span className="design-timeline-playhead" aria-hidden="true"
                  style={{ left: `${Math.min(1, Math.max(0, (time - timing.delay) / timing.duration)) * 100}%` }} />
              </div>
              <Button size="sm" variant="secondary" onClick={() => addKeyAtPlayhead(track)}>Add key</Button>
            </div>
          ))}
        </div>
        <div className="design-timeline-inspector">
          <div className="design-grid-2">
            <div className="design-field"><span>Starts on</span>
              <Select aria-label="Starts on" value={motion.trigger.kind} options={TRIGGERS.filter((t) => t !== 'after' || list.length > 1).map((t) => ({ value: t, label: t === 'after' ? 'After motion' : cap(t) }))}
                onChange={(kind) => write((m) => ({ ...m, trigger: kind === 'load' ? { kind: 'load' }
                  : kind === 'after' ? { kind: 'after', motionId: list.find((x) => x.id !== m.id)?.id }
                  : { kind: kind as MotionTriggerKind, sourceId: targets[0] ?? board.id } }))} />
            </div>
            {motion.trigger.kind === 'after' ? <div className="design-field"><span>After</span>
              <Select aria-label="After" value={motion.trigger.motionId ?? ''} options={list.filter((x) => x.id !== motion.id).map((x) => ({ value: x.id, label: x.name }))}
                onChange={(id) => write((m) => ({ ...m, trigger: { kind: 'after', motionId: id } }))} />
            </div> : motion.trigger.kind !== 'load' && <p className="design-hint">From {layerNames.get(motion.trigger.sourceId ?? '') ?? 'a deleted layer'}</p>}
            <div className="design-field"><span>Curve</span>
              <Select aria-label="Curve" value={typeof timing.easing === 'string' ? timing.easing : timing.easing.type === 'spring' ? 'spring' : 'ease'}
                options={CURVES.map((c) => ({ value: c, label: cap(c.replace(/-/g, ' ')) }))}
                onChange={(c) => write((m) => ({ ...m, easing: c === 'spring' ? { type: 'spring', stiffness: 170, damping: 12, mass: 1 } : c as MotionCurve }))} />
            </div>
            <NumField label="Duration" suffix="ms" min={1} max={MOTION_MAX_MS} value={timing.duration} onCommit={(duration) => write((m) => ({ ...m, duration }))} />
            <NumField label="Delay" suffix="ms" min={0} max={MOTION_MAX_MS} value={timing.delay} onCommit={(delay) => write((m) => ({ ...m, delay }))} />
            <NumField label="Stagger" suffix="ms" min={0} max={MOTION_MAX_MS} value={timing.stagger} onCommit={(stagger) => write((m) => ({ ...m, stagger }))} />
            <NumField label="Plays" min={1} max={MOTION_MAX_ITERATIONS} value={timing.iterations} onCommit={(n) => write((m) => ({ ...m, iterations: Math.round(n) }))} />
            <div className="design-field"><span>Direction</span>
              <Select aria-label="Direction" value={timing.direction} options={['normal', 'reverse', 'alternate'].map((d) => ({ value: d, label: cap(d) }))}
                onChange={(direction) => write((m) => ({ ...m, direction: direction as DesignMotion['direction'] }))} />
            </div>
          </div>
          {selectedTrack && selectedKey && <div className="design-timeline-key-fields">
            <NumField label="Key time" suffix="ms" min={0} max={timing.duration} value={ms(selectedKey.offset)}
              onCommit={(t) => moveKey(selectedTrack.id, keyRef!.index, t / timing.duration)} />
            <KeyValue track={selectedTrack} keyframe={selectedKey}
              onCommit={(value) => writeTrack(selectedTrack.id, (t) => ({ ...t, keyframes: t.keyframes.map((k, i) => (i === keyRef!.index ? { ...k, value } : k)) }))} />
            <Button size="sm" variant="secondary" disabled={selectedTrack.keyframes.length < 2} onClick={() => {
              writeTrack(selectedTrack.id, (t) => ({ ...t, keyframes: t.keyframes.filter((_, i) => i !== keyRef!.index) }));
              setKeyRef(null);
            }}>Delete key</Button>
          </div>}
          {problems.length > 0 && <ul className="design-timeline-problems" role="status">
            {[...new Set(problems.map((p) => p.message))].map((p) => <li key={p}>{p}</li>)}
          </ul>}
          {exported && <div className="design-timeline-export">
            <div className="design-field"><span>Export</span>
              <Select aria-label="Export format" value={format} options={[{ value: 'css', label: 'CSS' }, { value: 'waapi', label: 'Web Animations' }]}
                onChange={(f) => setFormat(f as MotionExportFormat)} />
            </div>
            <Button size="sm" variant="secondary" onClick={() => {
              void navigator.clipboard?.writeText(exported.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); },
                (err: unknown) => console.warn('Motion export: copy failed', err));
            }}>{copied ? 'Copied' : 'Copy code'}</Button>
            {exported.warnings.map((w) => <p key={w} className="design-hint">{w}</p>)}
          </div>}
        </div>
      </div>}
    </details>
  );
}
