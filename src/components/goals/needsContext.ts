/** What the goal window and the Decide and Approve pieces share with `NeedsRun` (#arc-1332). */
import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import type { Goal, NeedAnswer } from '../../lib/api/goals';

/** A question as it is on the screen, and how to read its goal again. */
export interface Asked {
  orgId: string;
  projectId: string;
  goalId: string;
  displayId: string;
  needId: string;
  refresh: () => void;
}

export interface Needs {
  /** "1 of 3" in the window's header while going through all. */
  position: ReactNode;
  /** The last answer with Undo, or why it was refused. */
  note: ReactNode;
  /** Grows when an answer is taken back or refused: the press on the screen no longer counts. */
  epoch: number;
  /** True after the first answer: the next title takes the focus. */
  focusTitle: MutableRefObject<boolean>;
  /** "Not yet" notes by need, so a refused answer does not lose them. */
  drafts: Map<string, string>;
  /** Goals whose screen the API said had changed: the build read next is the one looked at. */
  lookAgain: Set<string>;
  /** The build of the screen last shown, by goal, until it is answered: a newer approval has another need id. */
  shown: Map<string, string>;
  /** Says the screen changed; the press does not count. */
  screenChanged: () => void;
  show: (asked: Asked) => void;
  /** `said` is what the footer and the last message say about this answer. */
  answer: (asked: Asked, answer: NeedAnswer, said: string) => void;
}

export const NeedsContext = createContext<Needs | null>(null);

/** A press counts only for a question that is on the screen this long. */
export const SETTLE_MS = 300;

export function useQuestion(goal: Goal, orgId: string, needId: string, refresh: () => void) {
  const needs = useContext(NeedsContext)!;
  const since = useRef(Date.now());
  const sent = useRef(-1);
  const [pressed, setPressed] = useState<{ epoch: number; value: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const asked: Asked = { orgId, projectId: goal.projectId, goalId: goal.id, displayId: goal.displayId, needId, refresh };

  useEffect(() => {
    since.current = Date.now();
    needs.show(asked);
    if (needs.focusTitle.current) {
      root.current?.closest('.goal-now')?.querySelector<HTMLElement>('.goal-now-title')?.focus();
    }
  }, [needId]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    needs,
    root,
    chosen: pressed?.epoch === needs.epoch ? pressed.value : undefined,
    /** `changed` is true when what is on the screen is no longer what the press would answer. */
    press(value: string, answer: NeedAnswer, said: string, changed?: () => boolean) {
      if (sent.current === needs.epoch || Date.now() - since.current < SETTLE_MS) return;
      if (changed?.()) {
        since.current = Date.now();
        needs.screenChanged();
        return;
      }
      sent.current = needs.epoch;
      setPressed({ epoch: needs.epoch, value });
      needs.answer(asked, answer, said);
    },
  };
}
