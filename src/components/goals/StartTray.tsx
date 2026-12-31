/** The goals picked to start and the batches waiting for the AI, at the bottom of the page (#arc-1330). */
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Dialog, IconButton, Segmented } from 'arc-frontend/react';
import { useBoardGoals } from '../../hooks/useBoardGoals';
import { BOARD_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import type { GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import { getProjectColor } from '../../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import {
  copyStartText,
  dropBatch,
  startBatch,
  useStartChoice,
  useWaitingBatches,
  type WaitingBatch,
} from '../../lib/goals/start';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { AiChoice, StartTextByHand } from './now/ReadyStart';
import type { StartTraySlotProps } from './slots';

const AGENTS = ['1', '2', '3'].map((n) => ({ value: n, label: n }));

/** One project's picked goals, or one batch already copied. */
interface Line {
  project: GoalProjectSummary;
  goals: GoalCard[];
  batch?: WaitingBatch;
}

interface LineProps extends Line {
  /** Several lines: each says its project. */
  many: boolean;
  refused: boolean;
  onRefused: (batchId: string | null) => void;
  onCopied: (goalIds: string[]) => void;
  onRemove: (goalId: string) => void;
  onClear?: () => void;
}

function StartLine({ project, goals, batch, many, refused, onRefused, onCopied, onRemove, onClear }: LineProps) {
  const { fast } = useMotionTransition();
  const [choice, setChoice] = useStartChoice(project.projectId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const info = batch ? `Waiting for the AI in ${project.name}` : `Paste it in the AI opened in ${project.name}`;
  const later = goals.filter((goal) => goal.waitsFor.length);

  const copy = async () => {
    setFailure(null);
    if (batch) {
      onRefused((await copyStartText(batch.text)) ? null : batch.id);
      return;
    }
    setBusy(true);
    try {
      const ids = goals.map((goal) => goal.id);
      const made = await startBatch(project.organizationId, project.projectId, ids, choice);
      onRefused(made.copied ? null : made.batch.id);
      onCopied(ids);
    } catch (error) {
      console.error('Could not start the goals', error);
      setFailure(userMessage(error, WEB_ERROR.SAVE, { thing: 'the start text' }));
    } finally {
      setBusy(false);
    }
  };

  /** A batch is cleared by itself; the picked goals all at once. */
  const onDrop = batch ? () => dropBatch(batch.id) : onClear;
  const clear = onDrop ? (
    <Button size="sm" variant="quiet" onClick={onDrop}>
      Clear
    </Button>
  ) : null;
  const agents = !batch && goals.length > 1;

  return (
    <div className="goals-tray-line" role="group" aria-label={project.name}>
      {many ? (
        <span className="goals-tray-project">
          <span
            className="goals-tray-dot"
            style={{ background: getProjectColor({ id: project.projectId, color: project.color }) }}
            aria-hidden="true"
          />
          {project.name}
        </span>
      ) : null}
      <motion.p key={info} className="goals-tray-info" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
        {info}
        {later.map((goal) => (
          <span key={goal.id}>
            {goal.displayId} starts after {goal.waitsFor.join(', ')}
          </span>
        ))}
      </motion.p>
      <ul className="smart-copy-basket-tray-list">
        {goals.map((goal) => (
          <li key={goal.id} className="smart-copy-basket-tray-chip">
            <span title={goal.title}>{goal.displayId}</span>
            {batch ? null : (
              <IconButton icon="close" size="xs" variant="quiet" label={`Remove ${goal.displayId}`} onClick={() => onRemove(goal.id)} />
            )}
          </li>
        ))}
      </ul>
      <div className="goals-tray-row">
        {batch ? clear : <AiChoice tool={choice.tool} onSelect={(tool) => setChoice({ tool })} />}
        <Button
          className="goals-tray-copy"
          size="sm"
          variant={batch || many ? 'secondary' : 'primary'}
          icon="copy"
          aria-label={many ? `${batch ? 'Copy again' : 'Copy to start'} in ${project.name}` : undefined}
          disabled={busy}
          onClick={() => void copy()}
        >
          {batch ? 'Copy again' : 'Copy to start'}
        </Button>
      </div>
      {!batch && (agents || clear) ? (
        <div className="goals-tray-row">
          {agents ? (
            <span className="goals-tray-agents">
              Agents (3 recommended)
              <Segmented
                label="How many agents"
                options={AGENTS}
                value={String(choice.agents)}
                onSelect={(value) => setChoice({ agents: Number(value) })}
              />
            </span>
          ) : null}
          <span className="goals-tray-end">{clear}</span>
        </div>
      ) : null}
      {batch && refused ? <StartTextByHand text={batch.text} /> : null}
      {failure ? (
        <p className="goals-start-error" role="alert">
          {failure}
        </p>
      ) : null}
    </div>
  );
}

export function StartTray({ projects, goalIds, onStart, onClose }: StartTraySlotProps) {
  const { goals } = useBoardGoals();
  const waiting = useWaitingBatches();
  const { base } = useMotionTransition();
  const phone = useMediaQuery(BOARD_MOBILE_QUERY);
  const [open, setOpen] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  const byId = new Map((goals ?? []).map((goal) => [goal.id, goal]));
  const projectOf = (id: string) => projects.find((row) => row.projectId === id);
  const known = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);

  // The AI took a batch when one of its goals runs; goals that left Ready are no longer picked.
  useEffect(() => {
    if (!goals) return;
    for (const batch of waiting) {
      const cards = known(batch.goalIds);
      const taken = cards.some((goal) => goal.stage === 'running' || goal.stage === 'done');
      if (taken || (cards.length === batch.goalIds.length && cards.every((goal) => goal.stage !== 'ready'))) {
        dropBatch(batch.id);
      }
    }
    const still = goalIds.filter((id) => (byId.get(id)?.stage ?? 'ready') === 'ready');
    if (still.length !== goalIds.length) onStart(still);
  }, [goals, waiting, goalIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = known(goalIds).filter((goal) => goal.stage === 'ready');
  const lines: Line[] = [
    ...waiting.flatMap((batch) => {
      const project = projectOf(batch.projectId);
      return project ? [{ project, goals: known(batch.goalIds), batch }] : [];
    }),
    ...[...new Set(picked.map((goal) => goal.projectId))].flatMap((id) => {
      const project = projectOf(id);
      return project ? [{ project, goals: picked.filter((goal) => goal.projectId === id) }] : [];
    }),
  ];
  const shown = lines.length > 0;
  const count = lines.reduce((total, line) => total + (line.batch ? 0 : line.goals.length), 0);
  const title = count ? `${count} picked` : 'Waiting for the AI';
  const many = lines.length > 1;
  const singlePick = lines.filter((line) => !line.batch).length === 1;

  useEffect(() => {
    if (!shown) setOpen(false);
  }, [shown]);

  /** The page keeps room for the tray, so no card stays under it. */
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const body = (
    <>
      {lines.map((line) => (
        <StartLine
          key={line.batch?.id ?? line.project.projectId}
          {...line}
          many={many}
          refused={!!line.batch && refused === line.batch.id}
          onRefused={setRefused}
          onCopied={(ids) => onStart(goalIds.filter((id) => !ids.includes(id)))}
          onRemove={(goalId) => onStart(goalIds.filter((id) => id !== goalId))}
          onClear={!line.batch && singlePick ? onClose : undefined}
        />
      ))}
      {!singlePick && count ? (
        <Button size="sm" variant="quiet" className="goals-tray-end" onClick={onClose}>
          Clear
        </Button>
      ) : null}
    </>
  );

  return (
    <>
      {shown ? <div className="goals-tray-room" style={{ height }} aria-hidden="true" /> : null}
      <AnimatePresence>
        {shown ? (
          <motion.div
            key="tray"
            ref={measure}
            className={`smart-copy-basket-tray goals-tray${phone ? ' is-line' : ''}`}
            role="region"
            aria-label="Goals to start"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
          >
            {phone ? (
              <>
                <strong role="status">{title}</strong>
                <Button size="sm" variant="primary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
                  {count ? 'Start' : 'Open'}
                </Button>
              </>
            ) : (
              <>
                {count ? <strong className="goals-tray-title">{title}</strong> : null}
                {body}
              </>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
      {phone ? (
        <Dialog open={open && shown} onClose={() => setOpen(false)} title={title} className="goals-tray-sheet">
          {open ? body : null}
        </Dialog>
      ) : null}
    </>
  );
}
