/**
 * The drawing of an idea, kept current with its answers. It shows the picture of the option pressed last,
 * and otherwise the first drawing of the page.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Answer, DiscussionBlock, DiscussionOption, DiscussionPlace } from '../../lib/api/discussions';
import { activeOptions, isQuestion, visibleBlocks, type Question } from '../../lib/discussions/visible';
import { Flow } from './blocks/Flow';
import { Lanes } from './blocks/Lanes';
import { OptionPicture } from './blocks/OptionPicture';
import { Picture } from './blocks/Picture';
import { Sketch } from './blocks/Sketch';

interface Props {
  blocks: DiscussionBlock[];
  answers: Record<string, Answer>;
  place: DiscussionPlace;
  /** The question the person pressed last, which has no saved time yet. Otherwise the newest answer decides. */
  pressed?: string;
  /** The still picture of a card. */
  small?: boolean;
}

const pictured = (option: DiscussionOption) => !!(option.html || option.design_page_id);

/** The picture of what was really chosen, never of a recommendation. Of many picks, the last one that has one. */
function chosenPicture(question: Question, answers: Record<string, Answer>) {
  if (question.kind === 'amount') return undefined;
  const value = answers[question.id]?.value;
  const picked: unknown[] = Array.isArray(value) ? value : [value];
  return [...picked].reverse()
    .map((id) => question.options.find((o) => o.id === id && pictured(o)))
    .find(Boolean);
}

export const isDrawing = (b: DiscussionBlock) =>
  b.kind === 'sketch' || b.kind === 'flow' || b.kind === 'lanes' || b.kind === 'picture';

/** A tall flow or board is cut at the bottom before it gets smaller than this. */
const LEAST = 0.75;

/** Lays its children out `width` px wide, then makes them smaller until they are seen whole. */
function Fit({ width, children }: { width: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, top: 0, cut: false });
  useLayoutEffect(() => {
    const outer = box.current!;
    const inner = stage.current!;
    const measure = () => {
      // A flow is often narrower than the room it was laid out in.
      const wide = Number(inner.querySelector('svg.flow')?.getAttribute('width')) || inner.offsetWidth;
      const tall = inner.offsetHeight;
      if (!outer.clientWidth || !wide || !tall) return;
      const scale = Math.min(1, outer.clientWidth / wide, Math.max(LEAST, outer.clientHeight / tall));
      const top = Math.max(0, (outer.clientHeight - tall * scale) / 2);
      const cut = tall * scale > outer.clientHeight + 1;
      setFit((old) => (old.scale === scale && old.top === top && old.cut === cut ? old : { scale, top, cut }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(outer);
    watch.observe(inner);
    return () => watch.disconnect();
  });
  return (
    <div ref={box} className="main-drawing-fit" data-cut={fit.cut}>
      <div ref={stage} className="main-drawing-stage" style={{ width, top: fit.top, transform: `translateX(-50%) scale(${fit.scale})` }}>
        {children}
      </div>
    </div>
  );
}

/** `key` names what is seen, so a drawing that stays is not drawn again. */
function drawingOf({ blocks, answers, place, pressed, small }: Props): { key: string; node: ReactNode } | null {
  const visible = visibleBlocks(blocks, answers);
  const questions = visible.filter(isQuestion);
  const at = (q: Question) => answers[q.id]?.at ?? '';
  // A press counts until it is saved; then the times decide, so a newer answer from another tab shows here too.
  const last = pressed && !answers[pressed]?.at ? pressed : questions.filter(at).sort((a, b) => at(b).localeCompare(at(a)))[0]?.id;
  // Answers from before they carried a time: the last one on the page.
  const asked = last ? questions.filter((q) => q.id === last) : [...questions].reverse();
  const option = asked.map((q) => chosenPicture(q, answers)).find(Boolean);
  const optionDrawing = (shown: DiscussionOption) => ({
    key: shown.html ?? `${shown.design_page_id}/${shown.design_board_id}`,
    node: <OptionPicture option={shown} place={place} still={small} />,
  });
  if (option) return optionDrawing(option);

  const block = visible.find(isDrawing);
  switch (block?.kind) {
    case 'flow':
    case 'lanes': {
      const active = activeOptions(visible, answers);
      const node = block.kind === 'flow' ? <Flow block={block} active={active} /> : <Lanes block={block} active={active} />;
      return { key: block.id, node: small ? <Fit width={block.kind === 'flow' ? 640 : 480}>{node}</Fit> : node };
    }
    case 'sketch':
      return small
        ? optionDrawing({ id: block.id, label: block.title ?? 'Sketch', html: block.html })
        : { key: block.id, node: <Sketch block={block} /> };
    case 'picture':
      return small && block.design_page_id
        ? optionDrawing({ id: block.id, label: block.title ?? 'Picture', design_page_id: block.design_page_id, design_board_id: block.design_board_id })
        : { key: block.id, node: <Picture block={block} place={place} /> };
    default:
      return null;
  }
}

export function MainDrawing(props: Props) {
  const { small } = props;
  const drawing = drawingOf(props);
  return (
    <div className="discussion discussion-inline main-drawing" data-size={small ? 'small' : 'large'}>
      {drawing ? (
        // A card only shows the drawing: nothing in it takes a press or the focus, and it is not read aloud.
        <div key={drawing.key} className="discussion-in" inert={small} aria-hidden={small || undefined}>{drawing.node}</div>
      ) : <div className="main-drawing-none">The drawing comes next</div>}
    </div>
  );
}
