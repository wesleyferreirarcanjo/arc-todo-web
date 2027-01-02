import { useId, useRef, useState } from 'react';
import { Badge, Button, Field, Input } from 'arc-frontend/react';
import { fits, resultOf } from '../../../lib/discussions/visible';
import { CommentField } from '../../goals/CommentField';
import type { AnswerProps, BlockOf } from './types';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const measure = (value: number, unit?: string) => (unit ? `${number.format(value)} ${unit}` : number.format(value));

/** A number set with a slider or typed, with what it leads to. `block.results` holds only the rows to show. */
export function Amount({ block, answer, onAnswer, readOnly }: AnswerProps & { block: BlockOf<'amount'> }) {
  const { question, min, max, step, unit, results = [] } = block;
  const id = useId();
  const slider = useRef<HTMLInputElement>(null);
  /** What is being typed, which may not be a number yet. */
  const [draft, setDraft] = useState<string | null>(null);
  /** The answer before typing began, once a number on the way was sent: 99 on the way to 999 is not what was meant. */
  const before = useRef<{ value?: number } | null>(null);
  const stored = typeof answer?.value === 'number' ? answer.value : undefined;
  const shown = Math.min(max, Math.max(min, stored ?? block.suggested ?? min));
  const typed = (text: string) => (text.trim() && fits(block, Number(text)) ? Number(text) : undefined);
  const bad = draft !== null && typed(draft) === undefined;

  const send = (value: number | undefined, comment = answer?.comment) =>
    onAnswer(value !== undefined || comment ? { value, comment } : null);

  function type(text: string) {
    setDraft(text);
    const value = typed(text);
    if (value !== undefined) {
      before.current ??= { value: answer?.stale ? undefined : stored };
      send(value);
    } else if (before.current) {
      send(before.current.value);
      before.current = null;
    }
  }

  function settle() {
    setDraft(null);
    before.current = null;
  }

  return (
    <fieldset className="question" disabled={readOnly}>
      <legend>{question}</legend>
      {block.why && <p className="question-why">{block.why}</p>}
      {answer?.stale && <Badge tone="warning" className="question-stale">Changed, look again</Badge>}
      <div className="amount-box" data-answered={stored !== undefined && !answer?.stale}>
        <div className="amount-pick">
          <Input ref={slider} id={`${id}-slider`} type="range" className="amount-slider" min={min} max={max} step={step} value={shown}
            aria-label={question} aria-valuetext={measure(shown, unit)}
            onChange={(e) => { settle(); send(Number(e.target.value)); }} />
          <Field className="amount-number" id={`${id}-number`} label={question} hideLabel type="number" inputMode="decimal" min={min} max={max} step={step}
            end={unit} value={draft ?? String(shown)}
            error={bad ? `From ${number.format(min)} to ${measure(max, unit)}` : undefined}
            onChange={(e) => type(e.target.value)} onBlur={settle} />
        </div>
        {results.length > 0 && (
          <output className="amount-results" htmlFor={`${id}-slider ${id}-number`} aria-live="off">
            {results.map((row) => (
              <span key={row.id} className="amount-result">
                <span>{row.label}</span>
                <strong>{measure(resultOf(shown, row), row.unit)}</strong>
              </span>
            ))}
          </output>
        )}
        {!readOnly && (stored === undefined || answer?.stale) && (
          // The button goes away once used, so the slider takes the focus.
          <Button className="amount-use" onClick={() => { settle(); send(shown); slider.current?.focus(); }}>Use this amount</Button>
        )}
      </div>
      <CommentField about={question} value={answer?.comment ?? ''} disabled={readOnly}
        onChange={(comment) => send(stored !== undefined && fits(block, stored) ? stored : undefined, comment)} />
    </fieldset>
  );
}
