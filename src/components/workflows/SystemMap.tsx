import { useMemo, useRef, useState, useLayoutEffect } from 'react';
import type { WorkflowMap } from '../../lib/workflows/map';
import { changeFor, type useImpact } from './Impact';
import { Button } from '../Button';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { HandPalm, Minus, Plus } from '@phosphor-icons/react';
import { Branch, type Curve } from './Branch';
import { Thumbnail } from './VisitInspector';

type Edge = WorkflowMap['edges'][number];

/** One wording for screen coverage on the map and in the panel: text plus tone, never colour alone. */
export const coverageLabels: Record<string, [label: string, tone: string]> = {
  fresh: ['Passed', 'success'],
  failed: ['Failed', 'danger'],
  changed: ['Changed', 'warning'],
  blocked: ['Blocked', 'warning'],
  untested: ['Not run', 'neutral'],
  unknown: ['Unknown', 'neutral'],
};
const coverageText = (coverage: string) => (coverageLabels[coverage] ?? coverageLabels.unknown)[0];
type Point = { x: number; y: number; incoming?: Edge; children: Edge[] };

// Place each state on first discovery. Subsequent visits stay in the ordered trace.
export function layoutMap(entries: string[], edges: Edge[], explorer: boolean, mobile: boolean) {
  const result = new Map<string, Point>();
  const outgoing = new Map<string, Edge[]>();
  for (const edge of edges) {
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    outgoing.get(edge.from)!.push(edge);
  }
  const occupied = new Map<number, number[]>();
  const queue: Point[] = [];
  function place(id: string, x: number, y: number, incoming?: Edge) {
    if (result.has(id)) return;
    const rows = occupied.get(x) ?? [];
    while (y < (mobile ? 350 : 230) || rows.some(row => Math.abs(row - y) < 195)) y += 240;
    rows.push(y);
    occupied.set(x, rows);
    const point = { x, y, incoming, children: outgoing.get(id) ?? [] };
    result.set(id, point);
    queue.push(point);
  }
  for (const entry of entries) {
    place(entry, explorer ? 37 : 14, mobile ? 525 : explorer ? 534 : 552);
    for (const parent of queue) {
      const x = parent.x + (mobile ? 206 : explorer ? 304 : 204);
      const rise = explorer ? Math.max(60, 180 - 40 * occupied.size) : 100;
      const drop = explorer ? (rise === 60 ? 180 : rise + 40) : 100;
      parent.children.forEach((edge, index) => {
        const offset = parent.children.length === 1 ? (explorer ? 60 : 100) : index === 0 ? -rise : drop + (index - 1) * 240;
        place(edge.to, x, parent.y + offset, edge);
      });
    }
    queue.length = 0;
  }
  return result;
}

// Rebase every fork so sibling branches cannot displace its children on a phone.
export function mobileFork(entry: string, start: Point) {
  return layoutMap([entry], start.children, false, true);
}

// Keep linked paths together and use the space below them for standalone screens.
export function projectScene(points: Map<string, Point>) {
  const linked = [...points].filter(([, p]) => p.children.length || p.incoming);
  const singleRow = new Set(linked.map(([, p]) => p.x)).size === linked.length;
  const minY = Math.min(...linked.map(([, p]) => p.y));
  const scene = new Map(linked.map(([id, p]) => [id, { ...p, y: singleRow ? 88 : p.y - minY + 88 }]));
  const base = linked.length ? Math.max(...[...scene.values()].map(p => p.y)) + 264 : 88;
  const columns = Math.max(1, Math.ceil(Math.sqrt((points.size - linked.length) * 4)),
    ...linked.map(([, p]) => 1 + Math.round((p.x - 14) / 204)));
  let i = 0;
  for (const [id, point] of points) {
    if (scene.has(id)) continue;
    scene.set(id, { ...point, x: 14 + i % columns * 204, y: base + Math.floor(i / columns) * 264 });
    i++;
  }
  return scene;
}

type Props = {
  header?: React.ReactNode;
  projectId: string;
  impact: ReturnType<typeof useImpact>;
  map: WorkflowMap;
  group: WorkflowMap['groups'][number];
  mobile: boolean;
  selected?: string;
  onShowAll?: () => void;
  inspect: (state?: string, screen?: string, step?: string) => void;
  /** The screen a run is on, or where it failed: gets the selected outline. */
  activeState?: string;
  /** Screens a run reached; every other screen is muted while it is set. */
  reached?: ReadonlySet<string>;
  /** The active screen is where the run failed, not where it is running. */
  failed?: boolean;
};

export function SystemMap({ header, projectId, impact, map, group, selected, onShowAll, mobile, inspect, activeState, reached, failed }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{id:number; x:number; y:number} | null>(null);
  const [pan, setPan] = useState(false);
  const [paused, setPaused] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [zoom, setZoom] = useState(1);
  const nextBranch = useRef(false);
  const [branch, setBranch] = useState(0);
  const [filter, setFilter] = useState('');
  const [list, setList] = useState(false);
  const [follow, setFollow] = useState(false);
  const states = useMemo(() => new Map(map.states.map(s => [s.id,s])), [map.states]);
  const members = useMemo(() => new Map(map.states.flatMap(state => {
    const member = state.members?.find(m => m.workflowId === selected);
    return member ? [[state.id, member] as const] : [];
  })), [map, selected]);
  const warnings = useMemo(() => new Map(map.states.map(s => [s.id, changeFor(impact.report, members.get(s.id) ?? s)])), [map.states, impact.report, members]);
  const entries = useMemo(() => new Set([group.entryId, ...map.groups.map(g => g.entryId)]), [group, map]);
  const points = useMemo(() => layoutMap([...entries, ...states.keys()], map.edges, false, mobile), [entries, states, map, mobile]);
  const stops = [...points].filter(([id, point]) => entries.has(id) || !point.incoming || point.children.length > 0);
  const activeBranch = mobile && activeState ? stops.findIndex(([id, p]) =>
    id === activeState || p.children.some(edge => edge.to === activeState)) : -1;
  const currentBranch = activeBranch >= 0 ? activeBranch : branch % stops.length;
  const [entry, start] = stops[currentBranch];
  const width = 120;
  const scene = useMemo(() => mobile ? mobileFork(entry,start) : projectScene(points), [mobile,entry,start,points]);
  const visible = [...scene];
  const top = mobile ? Math.min(...visible.map(([,p]) => p.y)) - 88 : 0;
  const sizeX = Math.max(0, ...visible.map(([,p]) => p.x + width + 14));
  const footer = 156;
  const sizeY = Math.max(0, ...visible.map(([,p]) => p.y - top + width * 5/16 + footer));
  const curves = useMemo(() => {
    const result: Curve[] = [];
    for (const p of scene.values()) {
      for (const edge of p.children) {
        const child = scene.get(edge.to);
        if (!child || child === p) continue;
        result.push({
          x: p.x + width + 6, y: p.y - top,
          width: child.x - p.x - width - 12, dy: child.y - p.y,
          muted: (!!selected && !!edge.workflowIds && !edge.workflowIds.includes(selected)) || !!filter && states.get(edge.to)?.coverage !== filter && !(filter === 'changed' && warnings.get(edge.to)) || follow && !edge.count
            || !!reached && !reached.has(edge.to),
        });
      }
    }
    return result;
  }, [scene, width, top, filter, states, follow, warnings, reached, selected]);

  const positionKey = ['workflow-map', projectId, mobile, 'compact', selected ?? 'all'].join('/');
  const target = useRef<{x: number; y: number; scale: number} | null>(null);
  function frameMap(focus: boolean) {
    const el = viewport.current!;
    const subset = focus && selected ? visible.filter(([id]) => members.has(id)) : [];
    const nodes = subset.length ? subset : visible;
    const left = Math.min(...nodes.map(([,p]) => p.x)) - 14;
    const right = Math.max(...nodes.map(([,p]) => p.x)) + width + 14;
    const first = Math.min(...nodes.map(([,p]) => p.y)) - top - 88;
    const last = Math.max(...nodes.map(([,p]) => p.y)) - top + width * 5/16 + footer;
    const fit = !el.clientWidth ? 1 : Math.min(1.5, el.clientWidth/(right-left), el.clientHeight/(last-first));
    moveTo(Math.max(.2, fit), (left+right)/2, (first+last)/2);
  }
  function moveTo(next: number, x: number, y: number) {
    const el = viewport.current!;
    if (next === zoom && !list) {
      target.current = null;
      el.scrollLeft = x*zoom;
      el.scrollTop = y*zoom;
    } else {
      target.current = { x, y, scale: next };
      setZoom(next);
    }
  }
  useLayoutEffect(() => {
    const el = viewport.current!;
    if (list) return;
    const saved = sessionStorage.getItem(positionKey)?.split(',').map(Number);
    if (saved?.length === 4 && saved.every(Number.isFinite)) {
      setBranch(saved[3]);
      moveTo(saved[0], saved[1], saved[2]);
    } else {
      setBranch(0);
      frameMap(true);
    }
    return () => {
      const scale = Number(el.dataset.zoom);
      if (!target.current && scale && el.clientWidth) sessionStorage.setItem(positionKey,
        [scale,el.scrollLeft/scale,el.scrollTop/scale,el.dataset.branch].join(','));
    };
  }, [positionKey, list]);
  useLayoutEffect(() => {
    const el = viewport.current!;
    if (target.current?.scale === zoom && !list) {
      el.scrollLeft = target.current.x*zoom;
      el.scrollTop = target.current.y*zoom;
      target.current = null;
    }
  }, [zoom, list, positionKey]);
  useLayoutEffect(() => {
    if (list) return;
    const point = activeState && scene.get(activeState);
    if (point) moveTo(Math.max(1, zoom), point.x + width/2, point.y - top + 40);
    else if (nextBranch.current) frameMap(false);
    nextBranch.current = false;
  }, [activeState, branch, list]);
  function scale(value: number) {
    const el = viewport.current!;
    moveTo(Math.min(2, Math.max(.2, value)), el.scrollLeft/zoom, el.scrollTop/zoom);
  }
  function command(value: string) {
    switch (value) {
      case 'in': scale(zoom + .25); break;
      case 'out': scale(zoom - .25); break;
      case 'fit': setList(false); frameMap(false); break;
    }
  }
  const changed = [...points.keys()].map(id => states.get(id)).find(s => s && warnings.get(s.id));
  return <section className="wf-map" aria-label="System map" data-run={!!activeState || undefined}>
    <div className="wf-map-bar">
      {header}
      <div className="wf-tools">
        {selected && !mobile && <Button className="wf-show-all" variant="link" onClick={onShowAll}>Show all</Button>}
        {!list && <select name="screens" className="wf-filter" aria-label="Highlight screens by status" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All screens</option>
          {Object.entries(coverageLabels).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
        </select>}
        <Button variant="secondary" onClick={() => setList(!list)}>{list ? 'Show map' : 'Ordered steps'}</Button>
        {!list && map.edges.length > 0 && <Button variant="quiet" aria-pressed={follow} onClick={() => setFollow(!follow)}>Follow visits</Button>}
        {selected && <Button variant="secondary" onClick={() => inspect()}>Inspect workflow</Button>}
        {mobile && !list && stops.length > 1 && activeBranch < 0 && <Button variant="secondary" onClick={() => {
          nextBranch.current = true;
          setBranch((branch+1)%stops.length);
        }}>Next branch {currentBranch+1}/{stops.length}</Button>}
        {!reduced && !list && curves.length > 0 && <Button variant="quiet" onClick={() => setPaused(!paused)}
          aria-label={paused ? 'Resume arrows' : 'Pause arrows'}>
          {paused ? 'Resume' : 'Pause'}{!mobile && ' arrows'}
        </Button>}
        {!mobile && changed && <Button variant="secondary" onClick={() =>
          inspect(changed.id,members.get(changed.id)?.screenId ?? changed.screenId,warnings.get(changed.id)?.step.id)}>
          Review {warnings.get(changed.id)?.change.ref} change
        </Button>}
      </div>
      {!list && <div className="wf-navigation" role="group" aria-label="Map navigation">
        <Button variant="secondary" aria-pressed={pan} onClick={() => setPan(!pan)}><HandPalm aria-hidden />Pan</Button>
        <Button variant="secondary" aria-label="Zoom out" disabled={zoom <= .2} onClick={() => command('out')}><Minus aria-hidden /></Button>
        <output aria-label="Zoom">{Math.round(zoom*100)}%</output>
        <Button variant="secondary" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => command('in')}><Plus aria-hidden /></Button>
        <Button variant="secondary" onClick={() => command('fit')}>{mobile ? 'Fit' : 'Fit canvas'}</Button>
      </div>}
    </div>
    {!impact.report && impact.status}
    <div className="wf-viewport" ref={viewport} tabIndex={0} data-pan={pan && !list} data-zoom={list ? undefined : zoom} data-branch={branch}
      onKeyDown={e => {
        if (list) return;
        if (e.key === 'Escape') setPan(false);
        if (e.key === '+' || e.key === '=') command('in');
        if (e.key === '-') command('out');
        if (e.key === '0') command('fit');
      }}
      onPointerDown={e => {
        if (list || drag.current || e.button || (!pan && (e.pointerType !== 'mouse' || (e.target as Element).closest('button')))) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {id:e.pointerId, x:e.clientX + e.currentTarget.scrollLeft, y:e.clientY + e.currentTarget.scrollTop};
      }}
      onLostPointerCapture={e => { if (drag.current?.id === e.pointerId) drag.current = null; }}
      onPointerMove={e => {
        if (!drag.current || drag.current.id !== e.pointerId) return;
        e.currentTarget.scrollLeft = drag.current.x - e.clientX;
        e.currentTarget.scrollTop = drag.current.y - e.clientY;
      }}>
      {list && !map.edges.length ? <p>No connections between screens.</p> : list ? <ol>{map.edges.map((e,i) => <li key={i}>
        <Button variant="link" onClick={() => inspect(e.to,members.get(e.to)?.screenId ?? states.get(e.to)?.screenId)}>
          {states.get(e.from)?.title} → {e.label} → {states.get(e.to)?.title}
        </Button> {e.count ? e.count + ' visits' : 'Possible'} {e.error}
      </li>)}</ol> :
      <div className="wf-pan-space" style={{width:`calc(100% + ${sizeX*zoom}px)`,height:`calc(100% + ${sizeY*zoom}px)`}}>
      <div style={{width:sizeX*zoom,height:sizeY*zoom,overflow:'hidden'}}>
        <div className="wf-scene" style={{width:sizeX,height:sizeY,transform:'scale(' + zoom + ')'}}>
          <Branch curves={curves} loop paused={paused} />
          {visible.map(([id,p]) => {
            const state = states.get(id);
            if (!state) return null;
            const first = selected ? id === group.entryId : entries.has(id);
            const member = members.get(id);
            const screenId = member?.screenId ?? state.screenId;
            const outside = !!selected && !!state.members && !member;
            const edge = first ? undefined : p.incoming;
            const warning = warnings.get(id);
            const summary = warning && !(state.coverage === 'changed' && state.summary)
              ? warning.change.ref + ' changed' : state.summary || coverageText(state.coverage);
            const dim = outside || !!filter && state.coverage !== filter && !(filter === 'changed' && warning) || follow && edge?.count === 0
              || !!reached && !reached.has(id);
            const run = outside || !reached ? undefined : id === activeState ? (failed ? 'Failed here' : 'Running')
              : reached.has(id) ? 'Passed' : 'Not in this run';
            const status = run ? (run === 'Passed' ? 'fresh' : run === 'Failed here' ? 'failed' : 'untested')
              : warning && state.coverage !== 'failed' ? 'changed' : state.coverage;
            return <button key={id} className="wf-node" data-entry={first} data-active={id === activeState} data-fork={p.children.length > 1} data-muted={dim} data-status={status}
              onClick={() => inspect(id,screenId,warning?.step.id)}
              style={{left:p.x,top:p.y-top-width*5/16,width}}>
              <small>{first ? 'Start here' : edge?.label}</small>
              <Thumbnail project={projectId} state={state}
                maskedImageRef={impact.revision?.draft.screens.find(s => s.id === screenId)?.maskedImageRef} />
              <strong>{state.title}</strong>
              <small>{run || edge?.error || (state.coverage === 'failed' ? 'Failed' : summary)}{member && <> · {member.stepIds.length} {member.stepIds.length === 1 ? 'step' : 'steps'}</>}</small>
              {(zoom > 1 || follow) && <small>{edge?.count ? edge.count + ' visits' : 'Possible'} · {coverageText(state.coverage)}</small>}
              {zoom >= 1.5 && <small>{[...state.actions ?? [], ...state.assertions ?? []].join(' · ')}</small>}
            </button>;
          })}
        </div>
      </div></div>}
    </div>
    {mobile && <div className="sr-only">
      <small className="wf-progress" aria-live="polite">Branch {currentBranch+1} of {stops.length}   /   {states.get(entry)?.title}</small>
    </div>}
  </section>;
}
