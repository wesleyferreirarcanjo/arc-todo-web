import { useMemo, useRef, useState, useLayoutEffect } from 'react';
import type { WorkflowMap } from '../../lib/workflows/map';
import { changeFor, type useImpact } from './Impact';
import { Button } from '../Button';
import { Branch, type Curve } from './Branch';
import { Thumbnail } from './VisitInspector';

type Edge = WorkflowMap['edges'][number];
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
  projectName: string;
  explorer: boolean;
  toggleExplorer: () => void;
  mobile: boolean;
  inspect: (state?: string, screen?: string, step?: string) => void;
  openLibrary: () => void;
};

export function SystemMap({ projectId, impact, map, group, projectName, explorer, toggleExplorer, mobile, inspect, openLibrary }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{x:number; y:number} | null>(null);
  const [zoom, setZoom] = useState(1);
  const [branch, setBranch] = useState(0);
  const [filter, setFilter] = useState('');
  const [list, setList] = useState(false);
  const [follow, setFollow] = useState(false);
  const states = useMemo(() => new Map(map.states.map(s => [s.id,s])), [map.states]);
  const warnings = useMemo(() => new Map(map.states.map(s => [s.id, changeFor(impact.report, s)])), [map.states, impact.report]);
  const points = useMemo(() => layoutMap(group.entryId, map.edges, explorer, mobile), [group, map, explorer, mobile]);
  const forks = [...points].filter(([,p]) => p.children.length > 1);
  const stops = forks.length ? forks : [...points];
  const [entry, start] = stops[branch % stops.length];
  const width = mobile ? 130 : explorer ? 174 : 206;
  const top = mobile ? 285 : 150;
  const scene = useMemo(() => mobile ? mobileFork(entry,start) : points, [mobile,entry,start,points]);
  const visible = [...scene];
  const sizeX = Math.max(mobile ? 375 : explorer ? 1160 : 1440, ...visible.map(([,p]) => p.x + width + 14));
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
          width: mobile ? 72 : explorer ? 112 : 152, dy: child.y - p.y,
          muted: !!filter && states.get(edge.to)?.coverage !== filter && !(filter === 'changed' && warnings.get(edge.to)) || follow && !edge.count,
        });
      }
    }
    return result;
  }, [scene, mobile, width, top, explorer, filter, states, follow, warnings]);

  const positionKey = ['workflow-map', group.workflowId, group.revision, mobile, !mobile && explorer].join('/');
  useLayoutEffect(() => {
    const el = viewport.current!;
    const saved = sessionStorage.getItem(positionKey)?.split(',').map(Number);
    setZoom(saved?.[0] || 1);
    const restore = requestAnimationFrame(() => {
      el.scrollLeft = saved?.[1] || 0;
      el.scrollTop = saved?.[2] || 0;
    });
    setBranch(saved?.[3] || 0);
    return () => {
      cancelAnimationFrame(restore);
      sessionStorage.setItem(positionKey, [el.dataset.zoom,el.scrollLeft,el.scrollTop,el.dataset.branch].join(','));
    };
  }, [positionKey]);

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
  return <section className="wf-map" aria-label="System map">
    <div className="wf-tools">
      {(!explorer || mobile) && <Button id="wf-explorer-toggle" variant="secondary" aria-expanded={explorer} onClick={toggleExplorer}>
        {explorer ? 'Hide' : 'Show'} explorer
      </Button>}
      <div>
        <h1>{group.title}</h1>
        <small>{[projectName,group.module,points.size + ' screen states', ...mobile ? [] : [forks.length + ' branches']].join('   /   ')}</small>
      </div>
      {mobile ? <Button variant="secondary" onClick={() => {
        setList(false);
        setBranch((branch+1)%stops.length);
        viewport.current!.scrollTop = viewport.current!.scrollLeft = 0;
      }}>Next branch</Button> :
        <>
          <Button id={explorer ? 'wf-full-canvas' : undefined} variant="secondary" onClick={explorer ? toggleExplorer : () => command('fit')}>{explorer ? 'Full canvas' : 'Fit canvas'}</Button>
          <Button variant="secondary" onClick={() => inspect()}>Inspect workflow</Button>
        </>}
    </div>
    {!impact.report && impact.status}
    {!mobile && controls}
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
              ? warning.change.ref + ' changed' : state.summary || state.coverage;
            const dim = !!filter && state.coverage !== filter && !(filter === 'changed' && warning) || follow && edge?.count === 0;
            return <button key={id} className="wf-node" data-entry={first} data-fork={p.children.length > 1} data-muted={dim} data-status={warning && state.coverage !== 'failed' ? 'changed' : state.coverage}
              onClick={() => inspect(id,state.screenId,warning?.step.id)}
              style={{left:p.x,top:p.y-top-width*5/16,width}}>
              <small>{first ? 'Start here' : edge?.label}</small>
              <Thumbnail project={projectId} state={state}
                maskedImageRef={impact.revision?.draft.screens.find(s => s.id === state.screenId)?.maskedImageRef} />
              <strong>{state.title}</strong>
              <small>{edge?.error || (state.coverage === 'failed' ? 'Failed' : summary)}</small>
              {(zoom > 1 || follow) && <small>{edge?.count ? edge.count + ' visits' : 'Possible'} · {state.coverage}</small>}
              {zoom >= 1.5 && <small>{[...state.actions ?? [], ...state.assertions ?? []].join(' · ')}</small>}
            </button>;
          })}
          {!mobile && <div className="wf-review" style={{width,right:explorer ? 37 : 57,top:explorer ? 530 : 548}}>
            {changed && <Button variant="secondary" onClick={() => inspect(changed.id,changed.screenId,warnings.get(changed.id)?.step.id)}>Review {warnings.get(changed.id)?.change.ref} change</Button>}
            <Button variant="quiet" onClick={() => openLibrary()}>Open library</Button>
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
