/** A question with its options side by side; one press answers (#arc-1332). */
import { useEffect, type KeyboardEvent } from 'react';
import type { Goal, Need } from '../../../lib/api/goals';
import { NowPiece, type NowProps } from '../NowPiece';
import { useQuestion } from '../needsContext';
import { QuestionBlock } from '../QuestionBlock';

const EYEBROW = 'Needs your decision';
const ARROWS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Arrows only move the focus, because choosing a radio answers. Space and Enter choose. */
function onKeys(event: KeyboardEvent<HTMLDivElement>) {
  const radios = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const at = radios.indexOf(event.target as HTMLInputElement);
  if (at < 0) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    if (!event.repeat) radios[at].click();
  } else if (ARROWS[event.key]) {
    event.preventDefault();
    radios[(at + ARROWS[event.key] + radios.length) % radios.length].focus();
  }
}

function Question({ goal, orgId, refresh, need }: NowProps & { need: Extract<Need, { kind: 'decide' }> }) {
  const { body } = need;
  const { root, chosen, press } = useQuestion(goal, orgId, need.id, refresh);
  // The recommended one comes first.
  const options = [...body.options]
    .sort((a, b) => Number(b.id === body.recommended) - Number(a.id === body.recommended))
    .map((o) => ({ id: o.id, label: o.label, good: [o.good], bad: [o.bad], recommended: o.id === body.recommended }));
  const pick = (id: string) => {
    const option = options.find((o) => o.id === id);
    if (option) press(id, { optionId: id }, `${goal.displayId}: ${option.label}`);
  };

  useEffect(() => {
    const onDigit = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const typing = (event.target as Element).closest?.('input:not([type="radio"]), textarea, select');
      const option = options[Number(event.key) - 1];
      // A closed window keeps its content.
      if (typing || !option || !root.current?.closest('dialog')?.open) return;
      event.preventDefault();
      pick(option.id);
    };
    window.addEventListener('keydown', onDigit);
    return () => window.removeEventListener('keydown', onDigit);
  });

  return (
    <NowPiece eyebrow={EYEBROW} title={body.question}>
      <p className="goal-soft">{body.why} Press one to answer.</p>
      <div ref={root} className="goal-decide" onKeyDown={onKeys}>
        <QuestionBlock question={body.question} options={options} value={chosen} onSelect={pick} />
      </div>
    </NowPiece>
  );
}

export const needOf = (goal: Goal) => goal.needs.find((need) => need.id === goal.need?.id);

export function DecidePiece(props: NowProps) {
  const need = needOf(props.goal);
  // The card can tell of a need before the goal is read again.
  if (need?.kind !== 'decide') return <NowPiece eyebrow={EYEBROW} title={props.goal.need?.question ?? ''} />;
  return <Question key={need.id} {...props} need={need} />;
}
