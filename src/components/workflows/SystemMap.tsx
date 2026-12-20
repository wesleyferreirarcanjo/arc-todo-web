import { useMemo, useRef, useState, useLayoutEffect } from 'react';
import type { WorkflowMap } from '../../lib/workflows/map';
import { changeFor, type useImpact } from './Impact';
import { Button } from '../Button';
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
export function layoutMap(entry: string, edges: Edge[], explorer: boolean, mobile: boolean) {
  const result = new Map<string, Point>();
  const outgoing = new Map<string, Edge[]>();
  for (const edge of edges) {
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    outgoing.get(edge.from)!.push(edge);
  }
  result.set(entry, {
    x: mobile ? 14 : explorer ? 37 : 49,
    y: mobile ? 525 : explorer ? 534 : 552, children: [],
  });
  const occupied = new Map<number, number[]>();
  for (const [id, parent] of result) {
    const children = outgoing.get(id) ?? [];
    parent.children = children;
    const x = parent.x + (mobile ? 217 : explorer ? 304 : 376);
    const ys = occupied.get(x) ?? [];
    occupied.set(x, ys);
    children.forEach((edge, index) => {
      if (result.has(edge.to)) return;
      const rise = mobile ? 100 : Math.max(60, 180 - 40 * occupied.size);
      const drop = mobile ? 100 : rise === 60 ? 180 : explorer ? rise + 40 : rise;
      let y = parent.y + (children.length === 1 ? 60 : index === 0 ? -rise : drop + (index-1)*240);
      while (y < (mobile ? 350 : 230) || ys.some(row => Math.abs(row-y) < 195)) y += 240;
      ys.push(y);
      result.set(edge.to, { x, y, incoming: edge, children: [] });
    });
  }
  return result;
}

// Rebase every fork so sibling branches cannot displace its children on a phone.
export function mobileFork(entry: string, start: Point) {
  return layoutMap(entry, start.children, false, true);
}

type Props = {
  projectId: string;
  impact: ReturnType<typeof useImpact>;
  map: WorkflowMap;
  group: WorkflowMap['groups'][number];
  mobile: boolean;
  inspect: (state?: string, screen?: string, step?: string) => void;
  /** The screen a run is on, or where it failed: gets the selected outline. */
  activeState?: string;
  /** Screens a run reached; every other screen is muted while it is set. */
  reached?: ReadonlySet<string>;
  /** The active screen is where the run failed, not where it is running. */
  failed?: boolean;
};

export function SystemMap({ projectId, impact, map, group, mobile, inspect, activeState, reached, failed }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{x:number; y:number} | null>(null);
  const [zoom, setZoom] = useState(1);
  const [branch, setBranch] = useState(0);
  const [filter, setFilter] = useState('');
  const [list, setList] = useState(false);
  const [follow, setFollow] = useState(false);
  const states = useMemo(() => new Map(map.states.map(s => [s.id,s])), [map.states]);
  const warnings = useMemo(() => new Map(map.states.map(s => [s.id, changeFor(impact.report, s)])), [map.states, impact.report]);
  const points = useMemo(() => layoutMap(group.entryId, map.edges, false, mobile), [group, map, mobile]);
  const forks = [...points].filter(([,p]) => p.children.length > 1);
  const stops = forks.length ? forks : [...points];
  const [entry, start] = stops[branch % stops.length];
  const width = mobile ? 130 : 206;
  const top = mobile ? 285 : 150;
  const scene = useMemo(() => mobile ? mobileFork(entry,start) : points, [mobile,entry,start,points]);
  const visible = [...scene];
  const sizeX = Math.max(mobile ? 375 : 1440, ...visible.map(([,p]) => p.x + width + 14));
  const footer = zoom >= 1.5 ? 140 : zoom > 1 || follow ? 90 : 70;
  const sizeY = Math.max(mobile ? 473 : 750, ...visible.map(([,p]) => p.y - top + width * 5/16 + footer));
  const curves = useMemo(() => {
    const result: Curve[] = [];
    for (const p of scene.values()) {
      for (const edge of p.children) {
        const child = scene.get(edge.to);
        if (child?.incoming !== edge) continue;
        result.push({
          x: p.x + width + (mobile ? 7 : 9), y: p.y - top,
          width: mobile ? 72 : 152, dy: child.y - p.y,
          muted: !!filter && states.get(edge.to)?.coverage !== filter && !(filter === 'changed' && warnings.get(edge.to)) || follow && !edge.count
            || !!reached && !reached.has(edge.to),
        });
      }
    }
    return result;
  }, [scene, mobile, width, top, filter, states, follow, warnings, reached]);

  const positionKey = ['workflow-map', group.workflowId, group.revision, mobile, 'panel'].join('/');
  useLayoutEffect(() => {
    const el = viewport.current!;
    const saved = sessionStorage.getItem(positionKey)?.split(',').map(Number);
    // The panel leaves the map about half the old width: start fitted, never above 1.
    const fit = mobile || !el.clientWidth ? 1 : Math.max(.2, Math.min(1, el.clientWidth/sizeX, el.clientHeight/sizeY));
    setZoom(saved?.[0] || fit);
    let restored = false;
    const restore = requestAnimationFrame(() => {
      el.scrollLeft = saved?.[1] || 0;
      el.scrollTop = saved?.[2] || 0;
      restored = true;
    });
    setBranch(saved?.[3] || 0);
    return () => {
      cancelAnimationFrame(restore);
      // A mount torn down before its first frame never showed a position worth keeping.
      if (restored) sessionStorage.setItem(positionKey, [el.dataset.zoom,el.scrollLeft,el.scrollTop,el.dataset.branch].join(','));
    };
  }, [positionKey]); // Fit once per workflow open, not on every size change.

  function scale(value: number) {
    const el = viewport.current!;
    const next = Math.min(2, Math.max(.2, value));
    const x = (el.scrollLeft + el.clientWidth/2) * next/zoom;
    const y = (el.scrollTop + el.clientHeight/2) * next/zoom;
    setZoom(next);
    requestAnimationFrame(() => {
      el.scrollLeft = x - el.clientWidth/2;
      el.scrollTop = y - el.clientHeight/2;
    });
  }
  function command(value: string) {
    switch (value) {
      case 'in': scale(zoom + .25); break;
      case 'out': scale(zoom - .25); break;
      case 'trace': setFollow(!follow); break;
      case 'list': setList(!list); break;
      case 'inspect': inspect(); break;
      case 'fit': {
        const el = viewport.current!;
        setList(false);
        scale(Math.min(1, el.clientWidth/sizeX, el.clientHeight/sizeY));
        requestAnimationFrame(() => { el.scrollTop = el.scrollLeft = 0; });
        break;
      }
      default: setFilter(value);
    }
  }
  const changed = [...points.keys()].map(id => states.get(id)).find(s => s && warnings.get(s.id));
  const controls = <select name="screens" className="wf-filter" aria-label="Screens and map controls" value={filter} onChange={e => command(e.target.value)}>
    <option value="">Screens</option>
    {['fresh','failed','changed','blocked','untested','unknown'].map(v => <option key={v} value={v}>{v}</option>)}
    <option value="in">Zoom in</option><option value="out">Zoom out</option>
    <option value="fit">Fit canvas</option>
    <option value="trace">{follow ? 'All paths' : 'Follow visits'}</option>
    <option value="list">{list ? 'Show map' : 'Ordered steps'}</option>
    <option value="inspect">Inspect workflow</option>
  </select>;
  return <section className="wf-map" aria-label="System map" data-run={!!activeState || undefined}>
    <div className="wf-tools">
      {mobile ? <Button variant="secondary" onClick={() => {
        setList(false);
        setBranch((branch+1)%stops.length);
        viewport.current!.scrollTop = viewport.current!.scrollLeft = 0;
      }}>Next branch</Button> : <>
        {controls}
        <Button variant="secondary" onClick={() => command('fit')}>Fit canvas</Button>
      </>}
    </div>
    {!impact.report && impact.status}
    <div className="wf-viewport" ref={viewport} tabIndex={0} data-zoom={zoom} data-branch={branch}
      onKeyDown={e => {
        if (e.key === '+' || e.key === '=') command('in');
        if (e.key === '-') command('out');
        if (e.key === '0') command('fit');
      }}
      onPointerDown={e => {
        if (e.pointerType !== 'mouse' || e.button || (e.target as Element).closest('button')) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {x:e.clientX + e.currentTarget.scrollLeft, y:e.clientY + e.currentTarget.scrollTop};
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => {
        if (!drag.current) return;
        e.currentTarget.scrollLeft = drag.current.x - e.clientX;
        e.currentTarget.scrollTop = drag.current.y - e.clientY;
      }}>
      {list ? <ol>{map.edges.map((e,i) => <li key={i}>
        <Button variant="link" onClick={() => inspect(e.to,states.get(e.to)?.screenId)}>
          {states.get(e.from)?.title} → {e.label} → {states.get(e.to)?.title}
        </Button> {e.count ? e.count + ' visits' : 'Possible'} {e.error}
      </li>)}</ol> :
      <div style={{width:sizeX*zoom,height:sizeY*zoom,overflow:'hidden'}}>
        <div className="wf-scene" style={{width:sizeX,height:sizeY,transform:'scale(' + zoom + ')'}}>
          <Branch curves={curves} />
          {visible.map(([id,p]) => {
            const state = states.get(id);
            if (!state) return null;
            const first = mobile ? id === entry : id === group.entryId;
            const edge = first ? undefined : p.incoming;
            const warning = warnings.get(id);
            const summary = warning && !(state.coverage === 'changed' && state.summary)
              ? warning.change.ref + ' changed' : state.summary || coverageText(state.coverage);
            const dim = !!filter && state.coverage !== filter && !(filter === 'changed' && warning) || follow && edge?.count === 0
              || !!reached && !reached.has(id);
            const run = !reached ? undefined : id === activeState ? (failed ? 'Failed here' : 'Running')
              : reached.has(id) ? 'Passed' : 'Not in this run';
            const status = run ? (run === 'Passed' ? 'fresh' : run === 'Failed here' ? 'failed' : 'untested')
              : warning && state.coverage !== 'failed' ? 'changed' : state.coverage;
            return <button key={id} className="wf-node" data-entry={first} data-active={id === activeState} data-fork={p.children.length > 1} data-muted={dim} data-status={status}
              onClick={() => inspect(id,state.screenId,warning?.step.id)}
              style={{left:p.x,top:p.y-top-width*5/16,width}}>
              <small>{first ? 'Start here' : edge?.label}</small>
              <Thumbnail project={projectId} state={state}
                maskedImageRef={impact.revision?.draft.screens.find(s => s.id === state.screenId)?.maskedImageRef} />
              <strong>{state.title}</strong>
              <small>{run || edge?.error || (state.coverage === 'failed' ? 'Failed' : summary)}</small>
              {(zoom > 1 || follow) && <small>{edge?.count ? edge.count + ' visits' : 'Possible'} · {coverageText(state.coverage)}</small>}
              {zoom >= 1.5 && <small>{[...state.actions ?? [], ...state.assertions ?? []].join(' · ')}</small>}
            </button>;
          })}
          {!mobile && changed && <div className="wf-review" style={{width,right:57,top:548}}>
            <Button variant="secondary" onClick={() => inspect(changed.id,changed.screenId,warnings.get(changed.id)?.step.id)}>Review {warnings.get(changed.id)?.change.ref} change</Button>
          </div>}
        </div>
      </div>}
    </div>
    {mobile && <div className="wf-map-controls">
      <small className="wf-progress" aria-live="polite">Branch {branch%stops.length+1} of {stops.length}   /   {states.get(entry)?.title}</small>
      {controls}
    </div>}
  </section>;
}
