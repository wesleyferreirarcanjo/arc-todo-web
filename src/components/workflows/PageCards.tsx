import { useMemo } from 'react';
import { layoutPages, sketchKind, type PageLink, type SketchKind } from '../../lib/workflows/pages';
import type { MapArea, MapCard, MapLink, Tone } from '../../lib/workflows/areas';
import type { CardView } from './SystemMap';
import { Thumbnail } from './VisitInspector';
import { Pressable } from 'arc-frontend/react';

// Geometry in px at a 16px root; rendered in rem so it follows the user's text size.
export const PAGE = { w: 184, picture: 115, h: 176, x: 240, y: 212, gutter: 28 };
const rem = (px: number) => px / 16 + 'rem';

// Shapes on a 184 by 115 page: [x, y, width, height, tone]. 1 is faint, 2 is stronger, 3 is the main action.
type Shape = [x: number, y: number, w: number, h: number, tone: 1 | 2 | 3];
const row = (y: number): Shape[] => [[52, y, 14, 9, 2], [71, y + 2, 56, 5, 1], [152, y + 2, 22, 5, 1]];
const column = (x: number, cards: number): Shape[] => [[x, 28, 36, 4, 2],
  ...Array.from({ length: cards }, (_, i): Shape => [x, 37 + i * 24, 36, 20, 1])];
const tile = (x: number, y: number): Shape[] => [[x, y, 36, 22, 1], [x, y + 25, 26, 4, 2], [x, y + 32, 18, 3, 1]];
const field = (y: number): Shape[] => [[62, y, 24, 4, 2], [62, y + 7, 102, 10, 1]];
const sketches: Record<SketchKind, Shape[]> = {
  list: [[150, 10, 24, 9, 3], ...row(31), ...row(47), ...row(63), ...row(79), ...row(95)],
  cards: [[150, 10, 24, 9, 3], ...[28, 69].flatMap(y => [52, 95, 138].flatMap(x => tile(x, y)))],
  chart: [[52, 28, 36, 18, 1], [95, 28, 36, 18, 1], [138, 28, 36, 18, 1],
    ...[22, 34, 28, 44, 38, 50, 30, 42].map((h, i): Shape => [54 + i * 15, 106 - h, 9, h, i === 5 ? 3 : 2])],
  board: [[150, 10, 24, 9, 3], ...column(52, 3), ...column(95, 2), ...column(138, 1)],
  form: [...field(30), ...field(53), [62, 80, 102, 14, 1], [130, 99, 34, 9, 3]],
  dialog: [],
  detail: [[52, 28, 82, 78, 1], [140, 28, 34, 5, 2], [140, 38, 34, 16, 1], [140, 60, 34, 16, 1], [140, 97, 34, 9, 3]],
  settings: [[52, 30, 60, 5, 2], [52, 39, 86, 4, 1], [158, 31, 16, 9, 3], [52, 56, 48, 5, 2], [52, 65, 78, 4, 1], [158, 57, 16, 9, 1], [52, 82, 56, 5, 2], [52, 91, 70, 4, 1], [158, 83, 16, 9, 3]],
  error: [],
};
const shapes = (list: Shape[]) => list.map(([x, y, width, height, tone], i) =>
  <rect key={i} data-tone={tone} {...{ x, y, width, height }} rx={Math.min(3, height / 2)} />);

/** Stands in for a page with no recorded picture, so the map still shows what kind of page it is. */
function Sketch({ title }: { title: string }) {
  const kind = sketchKind(title);
  return <svg className="wm-sketch" viewBox="0 0 184 115" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
    <rect data-tone="side" width="42" height="115" />
    {shapes([[8, 10, 22, 5, 2], [8, 26, 26, 4, 1], [8, 36, 20, 4, 1], [8, 46, 24, 4, 1], [8, 56, 18, 4, 1], [52, 11, 46, 7, 2]])}
    {shapes(sketches[kind])}
    {kind === 'dialog' && <>
      {shapes([...row(31), ...row(95)])}
      <rect data-tone="sheet" x="58" y="27" width="110" height="72" rx="6" />
      {shapes([[68, 36, 42, 5, 2], [68, 48, 90, 10, 1], [68, 63, 90, 10, 1], [124, 82, 34, 9, 3]])}
    </>}
    {kind === 'error' && <>
      <path data-tone="mark" d="M113 38 L129 66 L97 66 Z M113 47 V55 M113 60 V60.5" />
      {shapes([[83, 76, 60, 5, 2], [91, 86, 44, 4, 1]])}
    </>}
  </svg>;
}

export function PagePicture({ project, card }: { project: string; card: MapCard }) {
  return <span className="wm-picture">
    <Sketch title={card.title} />
    <Thumbnail project={project} states={card.states} />
  </span>;
}

function curve({ from, to, wraps }: PageLink) {
  const x = from.col * PAGE.x + PAGE.w + 5, y = from.row * PAGE.y + PAGE.picture / 2;
  const x2 = to.col * PAGE.x - 8, y2 = to.row * PAGE.y + PAGE.picture / 2;
  if (!wraps) {
    const bend = (x2 - x) * .55;
    return `M ${x} ${y} C ${x + bend} ${y} ${x2 - bend} ${y2} ${x2} ${y2}`;
  }
  // Out to the right, back between the two lines, and into the next line from the left.
  const r = 12, right = x + 15, left = x2 - 14, gap = to.row * PAGE.y - (PAGE.y - PAGE.h) / 2;
  return `M ${x} ${y} H ${right - r} Q ${right} ${y} ${right} ${y + r} V ${gap - r} Q ${right} ${gap} ${right - r} ${gap}`
    + ` H ${left + r} Q ${left} ${gap} ${left} ${gap + r} V ${y2 - r} Q ${left} ${y2} ${left + r} ${y2} H ${x2}`;
}

/** One branching path of page pictures, drawn straight on the canvas. */
export function PageArea({ area, links, columns, view, status, project, lit, pick }: {
  area: MapArea; links: MapLink[]; columns: number; view: (card: MapCard) => CardView;
  status: [string, Tone]; project: string; lit: boolean; pick: (card: MapCard) => void;
}) {
  const layout = useMemo(() => layoutPages(area.cards, links, columns), [area, links, columns]);
  const width = layout.columns * PAGE.x - (PAGE.x - PAGE.w), height = layout.rows * PAGE.y - (PAGE.y - PAGE.h);
  const views = new Map(area.cards.map(c => [c.id, view(c)]));
  return <section className="wm-pages">
    <h2>{area.name} <span className="wm-area-status" data-tone={status[1]}>{status[0]}</span></h2>
    <div className="wm-page-path" style={{ width: rem(width), height: rem(height) }}>
      <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} style={{ width: rem(width), height: rem(height) }}>
        {layout.lines.map(line => {
          const x = line.to.col * PAGE.x - 8, y = line.to.row * PAGE.y + PAGE.picture / 2;
          const muted = views.get(line.from.card.id)!.muted || views.get(line.to.card.id)!.muted;
          return <g key={line.to.card.id} data-lit={lit} data-muted={muted}>
            <path d={curve(line)} />
            <path d={`M ${x - 6} ${y - 6} L ${x} ${y} L ${x - 6} ${y + 6}`} />
            <circle cx={line.from.col * PAGE.x + PAGE.w + 5} cy={line.from.row * PAGE.y + PAGE.picture / 2} r="3" />
          </g>;
        })}
      </svg>
      {layout.placed.map(({ card, col, row }) => {
        const v = views.get(card.id)!;
        return <Pressable key={card.id} className="wm-page" title={card.title} data-card={card.id}
          data-path={v.onPath} data-muted={v.muted} data-tone={v.status?.[1]} aria-current={v.current ? 'step' : undefined}
          style={{ left: rem(col * PAGE.x), top: rem(row * PAGE.y), width: rem(PAGE.w), height: rem(PAGE.h) }}
          onClick={() => pick(card)}>
          <PagePicture project={project} card={card} />
          <strong>{card.title}</strong>
          <small>{v.numbers && <b>{v.numbers}</b>}{v.action}</small>
          {v.status && <small className="wm-card-status">{v.status[0]}</small>}
        </Pressable>;
      })}
    </div>
  </section>;
}
