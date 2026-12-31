/** "Looks right" or "Not yet" with a note, on the screen to look at (#arc-1332). */
import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Button, Field } from 'arc-frontend/react';
import type { Need } from '../../../lib/api/goals';
import { useMotionTransition } from '../../../lib/motion/useMotionTransition';
import { NowPiece, type NowProps } from '../NowPiece';
import { useQuestion } from '../needsContext';
import { needOf } from './DecidePiece';

const EYEBROW = 'Needs your OK';

function Question({ goal, orgId, refresh, need }: NowProps & { need: Extract<Need, { kind: 'approve' }> }) {
  const { body } = need;
  const { needs, root, press } = useQuestion(goal, orgId, need.id, refresh);
  const { fast } = useMotionTransition();
  const [note, setNote] = useState(() => needs.drafts.get(need.id) ?? '');
  const [back, setBack] = useState(Boolean(note));
  const [error, setError] = useState('');
  // The address comes from an agent.
  const url = /^https?:\/\//i.test(body.url) ? body.url : undefined;
  /** The build the person was shown. A live update or a new approval must not change it unnoticed. */
  const seen = useRef(needs.shown.get(goal.id) ?? body.build);
  const see = (build: string) => {
    seen.current = build;
    needs.shown.set(goal.id, build);
  };
  useEffect(() => {
    if (body.build !== seen.current && needs.lookAgain.delete(goal.id)) see(body.build);
    else needs.shown.set(goal.id, seen.current);
    if (body.build !== seen.current) needs.screenChanged();
  }, [body.build]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = () => {
    if (body.build === seen.current) return false;
    see(body.build);
    return true;
  };
  const send = () => {
    if (!note.trim()) {
      setError('Say what is not right');
      return;
    }
    press(
      'no',
      { ok: false, note: note.trim(), build: seen.current },
      `${goal.displayId} sent back with your note`,
      changed,
    );
  };

  return (
    <NowPiece
      eyebrow={EYEBROW}
      title={body.ask}
      actions={
        back ? (
          <motion.div className="goal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
            <Field
              label="What is not right yet?"
              hideLabel
              placeholder="What is not right yet?"
              value={note}
              error={error || undefined}
              autoFocus
              onChange={(e) => {
                setNote(e.currentTarget.value);
                needs.drafts.set(need.id, e.currentTarget.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.repeat) send();
              }}
            />
            <Button
              onClick={() => {
                needs.drafts.delete(need.id);
                setNote('');
                setError('');
                setBack(false);
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" icon="send" onClick={send}>
              Send back
            </Button>
          </motion.div>
        ) : (
          <div className="goal-yes-no">
            <Button onClick={() => setBack(true)}>Not yet</Button>
            <Button
              variant="primary"
              icon="check"
              onClick={() => press('yes', { ok: true, build: seen.current }, `${goal.displayId} approved`, changed)}
            >
              Looks right
            </Button>
          </div>
        )
      }
    >
      <div ref={root} className="goal-approve">
        {body.checked.length ? <p className="goal-soft">AI checked: {body.checked.join(', ')}</p> : null}
        <div className="goal-screen">
          <p className="goal-screen-address">
            <span>{body.url.replace(/^https?:\/\//i, '')}</span>
            {body.loginLabel ? <span>Sign in as {body.loginLabel}</span> : null}
          </p>
          {body.steps?.length ? (
            <ol>
              {body.steps.map((step, at) => (
                <li key={at}>{step}</li>
              ))}
            </ol>
          ) : null}
          {url ? (
            // The extension signs in first (#arc-1333); without it this is a plain link.
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              data-arc-approve={need.id}
              data-org={orgId}
              data-project={goal.projectId}
              data-goal={goal.id}
            >
              Open the screen
            </a>
          ) : null}
        </div>
      </div>
    </NowPiece>
  );
}

export function ApprovePiece(props: NowProps) {
  const need = needOf(props.goal);
  if (need?.kind !== 'approve') return <NowPiece eyebrow={EYEBROW} title={props.goal.need?.question ?? ''} />;
  return <Question key={need.id} {...props} need={need} />;
}
