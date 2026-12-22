import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowsOut, CaretDown, Minus, Plus } from '@phosphor-icons/react';
import type { WorkflowDraft, WorkflowSummary } from '../../lib/workflows/library';
import type { WorkflowMap } from '../../lib/workflows/map';
import {
  actionLabel, areaStatus, buildAreas, layoutArea, resultKey, resultLabels, runMarks,
  type MapArea, type MapCard, type Placed, type Tone,
} from '../../lib/workflows/areas';
import { Button } from '../Button';
import { PAGE, PageArea, PagePicture } from './PageCards';
import './map.css';

// Card geometry in px at a 16px root; rendered in rem so it follows the user's text size.
const CARD = { w: 176, h: 84, x: 216, y: 108 };
const LIST = { indent: 32, h: 64, y: 76 };
const PICTURES = { indent: 20, h: 76, y: 88 };
const OPEN_BY_DEFAULT = 6;
const rem = (px: number) => px / 16 + 'rem';

/** Steps a person performs, numbered in order. The closing pass or fail step is a verdict, not a step. */
export function numberedSteps(draft?: WorkflowDraft) {
  return (draft?.steps ?? []).filter(s => s.action !== 'pass' && s.action !== 'fail');
}

const arrowHead = (x: number, y: number) => `M ${x - 5} ${y - 5} L ${x} ${y} L ${x - 5} ${y + 5}`;
function rowLink(from: Placed, to: Placed) {
  const x = from.col * CARD.x + CARD.w, y = from.row * CARD.y + CARD.h / 2;
  const x2 = to.col * CARD.x, y2 = to.row * CARD.y + CARD.h / 2;
  if (to.col <= from.col) {
    // The path wrapped: leave from below the card and enter the next row from above.
    const out = x - CARD.w / 2, into = x2 + CARD.w / 2, top = to.row * CARD.y, bend = top - 12;
    const down = `M ${out} ${from.row * CARD.y + CARD.h + 3} L ${out} ${bend - 4} Q ${out} ${bend} ${out - 4} ${bend}`;
    return `${down} L ${into + 4} ${bend} Q ${into} ${bend} ${into} ${bend + 3} L ${into} ${top - 2} M ${into - 4} ${top - 6} L ${into} ${top - 2} L ${into + 4} ${top - 6}`;
  }
  if (y === y2) return `M ${x + 7} ${y} L ${x2 - 7} ${y} ${arrowHead(x2 - 7, y2)}`;
  const trunk = x + 18;
  return `M ${x + 7} ${y} L ${trunk - 8} ${y} Q ${trunk} ${y} ${trunk} ${y + 8} L ${trunk} ${y2 - 8} Q ${trunk} ${y2} ${trunk + 8} ${y2} L ${x2 - 7} ${y2} ${arrowHead(x2 - 7, y2)}`;
}

export type CardView = {
  action: string; numbers: string; muted: boolean; onPath: boolean; current: boolean; status?: [string, Tone];
};
type AreaProps = {
  area: MapArea; links: ReturnType<typeof buildAreas>['links']; columns: number; tree: boolean;
  view: (card: MapCard) => CardView; open: boolean; path: boolean; toggle: () => void;
  status: [string, Tone]; muted: boolean; selected?: string; pick: (card: MapCard) => void;
  /** Set to show each page's picture beside its name. */
  project?: string;
};

function Area({ area, links, columns, tree, view, open, path, toggle, status, muted, selected, pick, project }: AreaProps) {
  const TREE = project ? PICTURES : LIST;
  const layout = useMemo(() => layoutArea(area.cards, links, tree ? Infinity : columns), [area, links, columns, tree]);
  const at = new Map(layout.placed.map(p => [p.card.id, p]));
  const lit = (p: Placed) => !!selected && !!p.workflowIds?.includes(selected);
  const width = tree ? 3 * TREE.indent : layout.columns * CARD.x - (CARD.x - CARD.w);
  const height = tree ? layout.placed.length * TREE.y - (TREE.y - TREE.h) : layout.rows * CARD.y - (CARD.y - CARD.h);
  const indent = (p: Placed) => Math.min(p.depth, 2) * TREE.indent;
  const paths = layout.placed.flatMap((p, i) => {
    if (!p.parent) return [];
    if (!tree) return [{ d: rowLink(at.get(p.parent)!, p), p }];
    const x = indent(p), y = i * TREE.y + TREE.h / 2;
    let above = i - 1;
    while (above > 0 && indent(layout.placed[above]) >= x) above--;
    const trunk = x - TREE.indent * 5 / 8;
    return [{ d: `M ${trunk} ${above * TREE.y + TREE.h} L ${trunk} ${y - 8} Q ${trunk} ${y} ${trunk + 8} ${y} L ${x - 4} ${y} ${arrowHead(x - 4, y)}`, p }];
  });
  // Highlighted arrows paint last so a shared trunk keeps their colour.
  paths.sort((a, b) => +lit(a.p) - +lit(b.p));
  return <section className="wm-area" data-open={open} data-path={path} data-muted={muted}
    style={open && !tree ? { flexBasis: rem(width + 40) } : undefined}>
    <h2><button type="button" className="wm-area-head" aria-expanded={open} onClick={toggle}>
      <span>{area.name}</span>
      <span className="wm-area-status" data-tone={status[1]}>{status[0]}</span>
      <CaretDown aria-hidden />
    </button></h2>
    {open && <div className="wm-cards" data-tree={tree} style={{ height: rem(height), width: tree ? undefined : rem(width) }}>
      <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} style={{ width: rem(width), height: rem(height) }}>
        {paths.map(({ d, p }) => <path key={p.card.id} d={d} data-lit={lit(p)} />)}
      </svg>
      {layout.placed.map((p, i) => {
        const v = view(p.card);
        const left = tree ? indent(p) : p.col * CARD.x;
        return <button key={p.card.id} type="button" className="wm-card" title={p.card.title} data-picture={!!project}
          data-path={v.onPath} data-muted={v.muted} data-tone={v.status?.[1]}
          aria-current={v.current ? 'step' : undefined} data-card={p.card.id}
          style={{ left: rem(left), top: rem(tree ? i * TREE.y : p.row * CARD.y), width: tree ? `calc(100% - ${rem(left)})` : rem(CARD.w), height: rem(tree ? TREE.h : CARD.h) }}
          onClick={() => pick(p.card)}>
          {project && <PagePicture project={project} card={p.card} />}
          <small>{v.numbers && <b>{v.numbers}</b>}{v.action}</small>
          <strong>{p.card.title}</strong>
          {v.status && <small className="wm-card-status">{v.status[0]}</small>}
        </button>;
      })}
    </div>}
  </section>;
}

export type MapLook = 'pages' | 'areas';
const looks: [MapLook, string][] = [['pages', 'Pages'], ['areas', 'Areas']];

type Props = {
  header?: ReactNode;
  projectId: string;
  /** Page pictures joined by lines, or text cards grouped in area panels. */
  look: MapLook;
  onLook: (look: MapLook) => void;
  map: WorkflowMap;
  summaries: Map<string, WorkflowSummary>;
  mobile: boolean;
  /** The workflow whose path is highlighted. */
  selected?: string;
  draft?: WorkflowDraft;
  step?: string;
  onShowAll: () => void;
  onOpen: (workflowId: string, revision: number, step?: string) => void;
  /** The screen a run is on, or where it failed. */
  activeState?: string;
  /** Screens a run reached; every other screen is muted while it is set. */
  reached?: ReadonlySet<string>;
  /** The active screen is where the run failed, not where it is running. */
  failed?: boolean;
};

export function SystemMap({ header, projectId, look, onLook, map, summaries, mobile, selected, draft, step, onShowAll, onOpen, activeState, reached, failed }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number }>(undefined);
  const [size, setSize] = useState({ width: 1116, height: 0, unit: 1 });
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState('');
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const { areas, links, cardOf } = useMemo(() => buildAreas(map), [map]);
  const marks = useMemo(() => runMarks(map, cardOf, summaries), [map, cardOf, summaries]);
  const groups = useMemo(() => new Map(map.groups.map(g => [g.workflowId, g])), [map]);
  const steps = useMemo(() => numberedSteps(draft), [draft]);
  const numberOf = useMemo(() => new Map(steps.map((s, i) => [s.id, i + 1])), [steps]);
  const active = activeState && cardOf.get(activeState);
  const reachedCards = useMemo(() => reached && new Set([...reached].map(id => cardOf.get(id))), [reached, cardOf]);

  useLayoutEffect(() => {
    const el = viewport.current, inner = scene.current;
    if (!el || !inner || typeof ResizeObserver === 'undefined') return;
    const measure = () => setSize({
      // clientWidth rounds up on fractional layouts, which would add a sideways scrollbar.
      width: Math.max(0, el.clientWidth - 1), height: inner.offsetHeight,
      unit: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1,
    });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { setToggled({}); viewport.current?.scrollTo?.({ top: 0, left: 0 }); }, [selected, look]);
  // Follow the run, and the step the panel shows. On phones only a run may move the page.
  useEffect(() => {
    if (!active && (mobile || !step)) return;
    scene.current!.querySelector('[aria-current]')?.scrollIntoView?.({ block: active ? 'center' : 'nearest', inline: 'nearest' });
  }, [active, step, mobile, look, draft]);

  const text = selected ? '' : query.trim().toLowerCase();
  const filtering = !selected && !!(text || result);
  const inResult = (id: string) => !result || resultKey(summaries.get(id)) === result;
  const named = (id: string) => {
    const g = groups.get(id);
    return !!g && (g.title + ' ' + g.module).toLowerCase().includes(text);
  };
  const matches = (card: MapCard) => card.members.some(m => inResult(m.workflowId) && (!text || named(m.workflowId)))
    || !!text && card.title.toLowerCase().includes(text) && card.members.some(m => inResult(m.workflowId));
  const found = text ? map.groups.filter(g => inResult(g.workflowId) && named(g.workflowId)) : [];

  const memberOf = (card: MapCard) => card.members.find(m => m.workflowId === selected);
  // A card made only to reach a workflow is not a screen on that workflow's path.
  const onPath = (card: MapCard) => !!memberOf(card) && card.states.length > 0;
  const numbersOf = (card: MapCard) => (memberOf(card)?.stepIds ?? []).flatMap(id => numberOf.get(id) ?? []).sort((a, b) => a - b);
  const areaSteps = (area: MapArea) => area.cards.filter(onPath).flatMap(numbersOf).sort((a, b) => a - b);

  let shown = areas;
  if (selected) {
    const path = areas.filter(a => a.cards.some(onPath)).sort((a, b) => (areaSteps(a)[0] ?? 0) - (areaSteps(b)[0] ?? 0));
    shown = mobile ? path : [...path, ...areas.filter(a => !path.includes(a))];
  } else if (filtering) shown = areas.filter(a => a.cards.some(matches));
  const pathCount = selected ? areas.filter(a => a.cards.some(onPath)).length : 0;

  function isOpen(area: MapArea, index: number) {
    if (toggled[area.name] !== undefined) return toggled[area.name];
    if (selected) return index < pathCount;
    if (filtering) return true;
    const attention = area.cards.some(c => marks.has(c.id));
    return attention || (!mobile && index < OPEN_BY_DEFAULT);
  }
  function view(card: MapCard): CardView {
    const path = onPath(card);
    const own = numbersOf(card);
    const first = own.length ? steps[own[0] - 1] : undefined;
    const stepCard = !!step && !!memberOf(card)?.stepIds.includes(step) && path;
    let status = selected ? undefined : marks.get(card.id);
    if (!status && !reachedCards && card.states.some(s => s.coverage === 'changed')) status = ['Changed', 'warning'];
    if (reachedCards && path) status = card.id === active ? (failed ? ['Failed here', 'danger'] : ['Running', 'info'])
      : reachedCards.has(card.id) ? ['Passed', 'success'] : ['Not in this run', 'neutral'];
    return {
      action: first ? actionLabel(first.action, first.target) : card.action,
      numbers: own.join(', '), onPath: path, status, current: active ? card.id === active : stepCard,
      muted: selected ? !path || !!reachedCards && !reachedCards.has(card.id) : filtering && !matches(card),
    };
  }
  function pick(area: MapArea, card: MapCard) {
    const member = memberOf(card)
      ?? card.members.find(m => filtering && inResult(m.workflowId) && (!text || named(m.workflowId)))
      ?? card.members.find(m => area.workflowIds.includes(m.workflowId)) ?? card.members[0];
    const group = member && groups.get(member.workflowId);
    if (group) onOpen(group.workflowId, group.revision, member.stepIds[0]);
  }

  const canZoom = !mobile;
  const pages = look === 'pages';
  const minZoom = pages ? .25 : .5;
  // Zooming out of the picture map makes room for more paths side by side, so the canvas stays full.
  const sceneWidth = pages ? size.width / Math.min(zoom, 1) : size.width;
  const pageColumns = Math.floor((sceneWidth / size.unit - 2 * PAGE.gutter + PAGE.x - PAGE.w) / PAGE.x);
  const tree = mobile || (pages ? size.width / size.unit < 2 * PAGE.x : size.width / size.unit < 2 * CARD.x);
  const canvas = pages && !tree;
  if (canvas) {
    // Workflows without a page of their own have no picture; their pages are on the map already.
    const withPages = (area: MapArea) => ({ ...area, cards: area.cards.filter(c => c.states.length > 0) });
    if (selected) {
      const cards = areas.flatMap(a => a.cards).filter(onPath).sort((a, b) => (numbersOf(a)[0] ?? 0) - (numbersOf(b)[0] ?? 0));
      shown = [{ name: 'Path', cards, workflowIds: [selected] }];
    } else shown = shown.map(withPages).filter(a => a.cards.length > 0);
  }
  const canvasLinks = useMemo(() => selected ? links.filter(l => l.workflowIds?.includes(selected)) : links, [links, selected]);
  const fit = () => {
    const el = viewport.current!;
    if (canvas) {
      const area = scene.current!.offsetWidth * scene.current!.offsetHeight || 1;
      setZoom(Math.max(minZoom, Math.min(1, Math.floor(Math.sqrt(el.clientWidth * el.clientHeight / area) * 90) / 100)));
    } else setZoom(Math.max(.5, Math.min(1, el.clientHeight / (scene.current!.offsetHeight || 1))));
    el.scrollTo?.({ top: 0, left: 0 });
  };
  const step25 = (by: number) => setZoom(z => Math.min(2, Math.max(minZoom, Math.round((z + by) * 4) / 4)));
  const columns = Math.max(1, Math.floor(size.width / size.unit / CARD.x));
  const pathStatus = (area: MapArea): [string, Tone] => {
    const n = areaSteps(area);
    if (!n.length) return areaStatus(area.workflowIds, summaries);
    if (n.length === 1) return ['Step ' + n[0], 'info'];
    return [n[n.length - 1] - n[0] === n.length - 1 ? `Steps ${n[0]} to ${n[n.length - 1]}` : n.length + ' steps', 'info'];
  };

  return <section className="wm" aria-label="Workflow map">
    {header}
    <div className="wm-bar">
      <div className="board-view-toggle" role="group" aria-label="Map view">
        {looks.map(([key, label]) => <button key={key} type="button" aria-pressed={look === key}
          className={'board-view-toggle-btn' + (look === key ? ' is-active' : '')}
          onClick={() => { setZoom(1); onLook(key); }}>{label}</button>)}
      </div>
      {selected ? !mobile && <Button variant="secondary" className="wm-all" onClick={onShowAll}>← Show all</Button> : <>
        <label className="wm-search">Find a workflow or screen
          <input type="search" value={query} placeholder="Name or area" onChange={e => { setQuery(e.target.value); setToggled({}); }} />
        </label>
        <select className="wm-filter" name="result" aria-label="Result" value={result} onChange={e => { setResult(e.target.value); setToggled({}); }}>
          <option value="">All results</option>
          {Object.entries(resultLabels).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </>}
      {canZoom && <div className="wm-zoom" role="group" aria-label="Map zoom">
        <Button variant="secondary" aria-label="Zoom out" disabled={zoom <= minZoom} onClick={() => step25(-.25)}><Minus aria-hidden /></Button>
        <output aria-label="Zoom">{Math.round(zoom * 100)}%</output>
        <Button variant="secondary" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => step25(.25)}><Plus aria-hidden /></Button>
        <Button variant="secondary" aria-label="Fit map" title="Fit map" onClick={fit}><ArrowsOut aria-hidden /></Button>
      </div>}
    </div>
    <div className="wm-viewport" ref={viewport} tabIndex={canZoom ? 0 : undefined} role={canZoom ? 'region' : undefined}
      aria-label={canZoom ? 'Map' : undefined} data-zoom={zoom} data-canvas={canvas || undefined}
      onKeyDown={e => {
        if (!canZoom || e.ctrlKey || e.metaKey) return;
        if (e.key === '+' || e.key === '=') step25(.25);
        if (e.key === '-') step25(-.25);
        if (e.key === '0') fit();
      }}
      onPointerDown={e => {
        if (!canZoom || e.button || e.pointerType !== 'mouse' || (e.target as Element).closest('button')) return;
        drag.current = { id: e.pointerId, x: e.clientX + e.currentTarget.scrollLeft, y: e.clientY + e.currentTarget.scrollTop };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onLostPointerCapture={() => { drag.current = undefined; }}
      onPointerMove={e => {
        if (drag.current?.id !== e.pointerId) return;
        e.currentTarget.scrollLeft = drag.current.x - e.clientX;
        e.currentTarget.scrollTop = drag.current.y - e.clientY;
      }}>
      <div style={zoom === 1 ? undefined : { width: sceneWidth * zoom, height: size.height * zoom, overflow: 'hidden' }}>
        <div className="wm-scene" ref={scene}
          style={zoom === 1 ? undefined : { width: sceneWidth, transform: `scale(${zoom})` } as CSSProperties}>
          {found.length > 0 && <ul className="wm-found" aria-label="Matching workflows">{found.map(g => {
            const [label, tone] = resultLabels[resultKey(summaries.get(g.workflowId))] ?? resultLabels.none;
            return <li key={g.workflowId}><button type="button" onClick={() => onOpen(g.workflowId, g.revision)}>
              <strong>{g.title}</strong><small>{g.module}</small><span data-tone={tone}>{label}</span>
            </button></li>;
          })}</ul>}
          {filtering && !shown.length && !found.length && <p role="status" className="wm-none">No matches.{' '}
            <Button variant="link" onClick={() => { setQuery(''); setResult(''); }}>Clear search</Button></p>}
          {canvas && shown.map(area => <PageArea key={selected ?? area.name} {...{ area, view }} links={canvasLinks} project={projectId}
            columns={Math.max(2, pageColumns)} lit={!!selected} pick={card => pick(area, card)}
            status={selected ? [area.cards.length === 1 ? '1 page' : area.cards.length + ' pages', 'neutral'] : areaStatus(area.workflowIds, summaries)} />)}
          {!canvas && shown.map((area, i) => {
            const open = isOpen(area, i);
            const path = selected ? i < pathCount : false;
            return <Fragment key={area.name}>
              <Area {...{ area, links, columns, view, open, path, selected, tree }} project={pages ? projectId : undefined}
                muted={!!selected && !path} pick={card => pick(area, card)}
                status={path ? pathStatus(area) : areaStatus(area.workflowIds, summaries)}
                toggle={() => setToggled({ ...toggled, [area.name]: !open })} />
              {path && i < pathCount - 1 && <ArrowDown className="wm-next" aria-hidden />}
            </Fragment>;
          })}
        </div>
      </div>
    </div>
  </section>;
}
