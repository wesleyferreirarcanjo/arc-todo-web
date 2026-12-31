/**
 * Answers, Undo and the run through everything that needs the person (#arc-1332).
 * It stands around the goal window, which only shows what this says.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Toast } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { ApiError } from '../../lib/api/client';
import { answerNeed, fetchGoal, undoNeed, type GoalCard, type GoalProjectSummary, type NeedAnswer } from '../../lib/api/goals';
import { fetchAssignableUsers } from '../../lib/api/projects';
import { goalRef } from '../../lib/goals/model';
import { ApprovePiece } from './now/ApprovePiece';
import { DecidePiece } from './now/DecidePiece';
import { registerNow } from './NowPiece';
import { NeedsContext, type Asked } from './needsContext';

registerNow('decide', DecidePiece);
registerNow('approve', ApprovePiece);

const CHANGED = 'The screen changed. Look again';

/** An answer that can be taken back. */
interface Given extends Asked {
  /** False when the API refused it. */
  sent: Promise<boolean>;
  run: GoalCard[] | null;
}

interface Note {
  text: string;
  error?: boolean;
  undo?: Given;
}

export interface NeedsRunProps {
  /** Full number (`arc-12`) of the goal in the window, or null. */
  open: string | null;
  /** The goals being gone through; null when one goal was opened. */
  run: GoalCard[] | null;
  onRun: (run: GoalCard[] | null) => void;
  /** Acronym of the project the page is in. */
  project: string | null;
  projects: GoalProjectSummary[];
  onMove: (number: string) => void;
  onClose: () => void;
  children: ReactNode;
}

export function NeedsRun(props: NeedsRunProps) {
  const { open, run, children } = props;
  const { goals, connected } = useGoalsLive();
  const [note, setNote] = useState<Note | null>(null);
  const [done, setDone] = useState<Note | null>(null);
  const [epoch, setEpoch] = useState(0);
  const answered = useRef(new Set<string>());
  const drafts = useRef(new Map<string, string>()).current;
  const lookAgain = useRef(new Set<string>()).current;
  const shown = useRef(new Map<string, string>()).current;
  const focusTitle = useRef(false);
  const seen = useRef<(Asked & { wasLive: boolean }) | null>(null);
  /** What the calls that come back later read. */
  const now = useRef({ ...props, goals });
  now.current = { ...props, goals };

  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) {
      setNote(null);
      seen.current = null;
      focusTitle.current = false;
      now.current.onRun(null);
    }
    wasOpen.current = open;
  }, [open]);

  const goTo = (displayId: string) => {
    const number = goalRef({ displayId }, null);
    if (now.current.open !== number) now.current.onMove(number);
  };

  /** To the next question that waits, or out with the last message. */
  const advance = (goalId: string, last: Note) => {
    const { run: list, goals: live, project, projects, onClose, onRun } = now.current;
    if (!list) return;
    const at = list.findIndex((goal) => goal.id === goalId);
    const next = [...list.slice(at + 1), ...list.slice(0, Math.max(at, 0))].find((goal) => {
      const need = (live.get(goal.id) ?? goal).need;
      return need && !answered.current.has(need.id);
    });
    if (next) {
      goTo(next.displayId);
      return;
    }
    const elsewhere = project
      ? projects
          .filter((row) => row.acronym.toLowerCase() !== project.toLowerCase())
          .reduce((total, row) => total + row.needs.length, 0)
      : 0;
    const text = last.undo ? 'Nothing else needs you' : `${last.text}. Nothing else needs you`;
    setDone({ ...last, text: elsewhere ? `${text}. ${elsewhere} more in other projects` : text });
    onRun(null);
    onClose();
  };

  /** Says who else settled the question and moves on. False while it is still open. */
  const settledElsewhere = async (asked: Asked) => {
    const goal = await fetchGoal(asked.orgId, asked.projectId, asked.goalId);
    const need = goal.needs.find((item) => item.id === asked.needId);
    if (need?.state === 'open') return false;
    // Newer code: this approval was withdrawn and another one took its place. Stay and show it.
    if (need?.state === 'withdrawn' && need.kind === 'approve' &&
        goal.needs.some((item) => item.kind === 'approve' && item.state === 'open')) {
      setNote({ text: CHANGED, error: true });
      asked.refresh();
      return false;
    }
    const users = await fetchAssignableUsers(asked.orgId, asked.projectId).catch((error: unknown) => {
      console.error('Could not load the people', error);
      return [];
    });
    const who = users.find((user) => user.id === need?.answeredById)?.username ?? 'Someone else';
    const said = {
      text: need?.state === 'answered' ? `${who} answered ${asked.displayId}` : `The question of ${asked.displayId} was withdrawn`,
    };
    answered.current.add(asked.needId);
    setNote(said);
    asked.refresh();
    advance(asked.goalId, said);
    return true;
  };

  // Answered on another device while it is open here.
  useEffect(() => {
    const asked = seen.current;
    if (!asked || !connected || open !== goalRef(asked, null)) return;
    const card = goals.get(asked.goalId);
    if (card?.need?.id === asked.needId) {
      asked.wasLive = true;
      return;
    }
    if (!card && !asked.wasLive) return;
    seen.current = null;
    settledElsewhere(asked).catch((error: unknown) => console.error('Could not read the answered question', error));
  }, [goals, connected, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const refused = async (given: Given, error: unknown) => {
    console.error('Could not send the answer', error);
    answered.current.delete(given.needId);
    const stale = error instanceof ApiError && error.status === 409;
    if (stale) {
      try {
        if (await settledElsewhere(given)) return;
      } catch (readError) {
        console.error('Could not read the question again', readError);
      }
    }
    // The person is told below, so one new press answers for what is shown next.
    if (stale) lookAgain.add(given.goalId);
    setEpoch((n) => n + 1);
    setDone(null);
    const reason = error instanceof Error && error.message ? error.message : 'Could not send. Try again.';
    setNote({ text: stale ? CHANGED : reason, error: true });
    if (given.run && !now.current.run) now.current.onRun(given.run);
    goTo(given.displayId);
    given.refresh();
  };

  const answer = (asked: Asked, value: NeedAnswer, said: string) => {
    seen.current = null;
    focusTitle.current = true;
    answered.current.add(asked.needId);
    const call = answerNeed(asked.orgId, asked.projectId, asked.goalId, asked.needId, value);
    const given: Given = {
      ...asked,
      run: now.current.run,
      sent: call.then(
        () => {
          drafts.delete(asked.needId);
          shown.delete(asked.goalId);
          asked.refresh();
          return true;
        },
        async (error: unknown) => {
          await refused(given, error);
          return false;
        },
      ),
    };
    const last = { text: said, undo: given };
    setDone(null);
    setNote(last);
    advance(asked.goalId, last);
  };

  const undo = async (given: Given) => {
    setDone(null);
    setNote(null);
    if (!(await given.sent)) return;
    try {
      await undoNeed(given.orgId, given.projectId, given.goalId, given.needId);
      answered.current.delete(given.needId);
      setEpoch((n) => n + 1);
    } catch (error) {
      console.error('Could not undo the answer', error);
      setNote({ text: error instanceof Error && error.message ? error.message : 'Could not undo.', error: true });
    }
    if (given.run && !now.current.run) now.current.onRun(given.run);
    goTo(given.displayId);
    given.refresh();
  };

  const at = run?.findIndex((goal) => goalRef(goal, null) === open) ?? -1;

  return (
    <NeedsContext.Provider
      value={{
        position: run && at >= 0 ? <span className="goal-soft goal-position">{`${at + 1} of ${run.length}`}</span> : null,
        note: note ? (
          <span className={note.error ? undefined : 'goal-said'}>
            {note.text}
            {note.undo ? (
              <Button variant="link" size="sm" onClick={() => void undo(note.undo!)}>
                Undo
              </Button>
            ) : null}
          </span>
        ) : null,
        epoch,
        focusTitle,
        drafts,
        lookAgain,
        shown,
        screenChanged: () => setNote({ text: CHANGED, error: true }),
        show: (asked) => {
          seen.current = { ...asked, wasLive: now.current.goals.get(asked.goalId)?.need?.id === asked.needId };
        },
        answer,
      }}
    >
      {children}
      <Toast
        open={Boolean(done)}
        message={done?.text ?? ''}
        actionLabel={done?.undo ? 'Undo' : undefined}
        onAction={done?.undo ? () => void undo(done.undo!) : undefined}
        onDismiss={() => setDone(null)}
        duration={8000}
      />
    </NeedsContext.Provider>
  );
}
