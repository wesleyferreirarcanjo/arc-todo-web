import { useMemo, useRef, useState, useLayoutEffect } from 'react';
import type { WorkflowMap } from '../../lib/workflows/map';
import { changeFor, type useImpact } from './Impact';
import { Button } from '../Button';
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

type Props = {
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

export function SystemMap({ projectId, impact, map, group, selected, onShowAll, mobile, inspect, activeState, reached, failed }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{id:number; x:number; y:number} | null>(null);
  const [pan, setPan] = useState(false);
  const [zoom, setZoom] = useState(1);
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
  const [entry, start] = stops[branch % stops.length];
  const width = 120;
  const top = mobile ? 345 : 150;
  const scene = useMemo(() => mobile ? mobileFork(entry,start) : points, [mobile,entry,start,points]);
  const visible = [...scene];
  const sizeX = Math.max(0, ...visible.map(([,p]) => p.x + width + 14));
  const footer = zoom >= 1.5 ? 140 : zoom > 1 || follow ? 90 : 70;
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

  const positionKey = ['workflow-map', projectId, mobile, 'panel'].join('/');
  useLayoutEffect(() => {
    const el = viewport.current!;
    const saved = sessionStorage.getItem(positionKey)?.split(',').map(Number);
    // The panel leaves the map about half the old width: start fitted, never above 1.
    const fit = !el.clientWidth ? 1 : Math.max(.2, Math.min(1, el.clientWidth/sizeX, mobile ? 1 : el.clientHeight/sizeY));
    setZoom(saved?.[0] || fit);
    let restored = false;
    const restore = requestAnimationFrame(() => {
      el.scrollLeft = saved ? saved[1] + el.clientWidth/2 : sizeX*fit/2;
      el.scrollTop = saved ? saved[2] + el.clientHeight/2 : sizeY*fit/2;
      restored = true;
    });
    setBranch(saved?.[3] || 0);
    return () => {
      cancelAnimationFrame(restore);
      // A mount torn down before its first frame never showed a position worth keeping.
      if (restored && el.dataset.zoom) sessionStorage.setItem(positionKey, [el.dataset.zoom,el.scrollLeft-el.clientWidth/2,el.scrollTop-el.clientHeight/2,el.dataset.branch].join(','));
    };
  }, [positionKey]); // Fit once per project open, not on every size change.

  function scale(value: number) {
    const el = viewport.current!;
    const next = Math.min(2, Math.max(.2, value));
    // The half-viewport gutters make scroll offsets the map point at the center.
    const x = el.scrollLeft * next/zoom;
    const y = el.scrollTop * next/zoom;
    setZoom(next);
    requestAnimationFrame(() => {
      el.scrollLeft = x;
      el.scrollTop = y;
    });
  }
  function command(value: string) {
    switch (value) {
      case 'in': scale(zoom + .25); break;
      case 'out': scale(zoom - .25); break;
      case 'trace': setFollow(!follow); break;
      case 'list':
        if (list) command('fit');
        else setList(true);
        break;
      case 'inspect': inspect(); break;
      case 'fit': {
        const el = viewport.current!;
        setList(false);
        const fit = Math.max(.2, Math.min(1, el.clientWidth/sizeX, el.clientHeight/sizeY));
        setZoom(fit);
        requestAnimationFrame(() => {
          el.scrollLeft = (el.scrollWidth - el.clientWidth)/2;
          el.scrollTop = (el.scrollHeight - el.clientHeight)/2;
        });
        break;
      }
      default: setFilter(value);
    }
  }
  const changed = [...points.keys()].map(id => states.get(id)).find(s => s && warnings.get(s.id));
  const controls = <select name="screens" className="wf-filter" aria-label="Screens and map controls" value={filter} onChange={e => command(e.target.value)}>
    <option value="">Screens</option>
    {['fresh','failed','changed','blocked','untested','unknown'].map(v => <option key={v} value={v}>{v}</option>)}
    <option value="fit">Fit canvas</option>
    <option value="trace">{follow ? 'All paths' : 'Follow visits'}</option>
    <option value="list">{list ? 'Show map' : 'Ordered steps'}</option>
    <option value="inspect">Inspect workflow</option>
  </select>;
  return <section className="wf-map" aria-label="System map" data-run={!!activeState || undefined}>
    <div className="wf-tools">
      {selected && !mobile && <>
        <div><small>{group.title}{members.size > 0 && <>  /  {members.size} of {map.states.length} screens</>}</small></div>
        <Button className="wf-show-all" variant="link" onClick={onShowAll}>Show all</Button>
      </>}
      {mobile ? <Button variant="secondary" onClick={() => {
        setList(false);
        setBranch((branch+1)%stops.length);
        requestAnimationFrame(() => {
          const el = viewport.current;
          if (el) {
            el.scrollLeft = el.clientWidth/2;
            el.scrollTop = el.clientHeight/2;
          }
        });
      }}>Next branch</Button> : <>
        {controls}
        <Button variant="secondary" onClick={() => command('fit')}>Fit canvas</Button>
      </>}
    </div>
    {!impact.report && impact.status}
    {!list && <div className="wf-navigation" role="group" aria-label="Map navigation">
      <Button variant="secondary" aria-pressed={pan} onClick={() => setPan(!pan)}><HandPalm aria-hidden />Pan</Button>
      <Button variant="secondary" aria-label="Zoom out" disabled={zoom <= .2} onClick={() => command('out')}><Minus aria-hidden /></Button>
      <output aria-label="Zoom">{Math.round(zoom*100)}%</output>
      <Button variant="secondary" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => command('in')}><Plus aria-hidden /></Button>
      {mobile && <Button variant="secondary" onClick={() => command('fit')}>Fit</Button>}
    </div>}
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
      {list ? <ol>{map.edges.map((e,i) => <li key={i}>
        <Button variant="link" onClick={() => inspect(e.to,members.get(e.to)?.screenId ?? states.get(e.to)?.screenId)}>
          {states.get(e.from)?.title} → {e.label} → {states.get(e.to)?.title}
        </Button> {e.count ? e.count + ' visits' : 'Possible'} {e.error}
      </li>)}</ol> :
      <div className="wf-pan-space" style={{width:`calc(100% + ${sizeX*zoom}px)`,height:`calc(100% + ${sizeY*zoom}px)`}}>
      <div style={{width:sizeX*zoom,height:sizeY*zoom,overflow:'hidden'}}>
        <div className="wf-scene" style={{width:sizeX,height:sizeY,transform:'scale(' + zoom + ')'}}>
          <Branch curves={curves} />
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
          {!mobile && changed && <div className="wf-review" style={{width,right:57,top:548}}>
            <Button variant="secondary" onClick={() => inspect(changed.id,members.get(changed.id)?.screenId ?? changed.screenId,warnings.get(changed.id)?.step.id)}>Review {warnings.get(changed.id)?.change.ref} change</Button>
          </div>}
        </div>
      </div></div>}
    </div>
    {mobile && <div className="wf-map-controls">
      <small className="wf-progress" aria-live="polite">Branch {branch%stops.length+1} of {stops.length}   /   {states.get(entry)?.title}</small>
      {controls}
    </div>}
  </section>;
}
