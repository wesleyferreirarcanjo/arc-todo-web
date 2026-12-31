/** The frame of the "Now" part of the goal window, and the place other cards fill. */
import { createContext, useContext, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Goal, GoalStage, NeedKind } from '../../lib/api/goals';
import type { SaveGoal } from '../../lib/api/goalWindow';

/** An open need wins over the stage. */
export type NowKind = NeedKind | GoalStage;

export interface NowProps {
  goal: Goal;
  orgId: string;
  /** Changes the goal and reads it again. False when the API refused; the window says why. */
  save: (patch: SaveGoal) => Promise<boolean>;
  /** Reads the goal again, after a call the piece made itself. */
  refresh: () => void;
}

const registry = new Map<NowKind, ComponentType<NowProps>>();

/** Puts another piece in the "Now" place: Decide and Approve (#arc-1332). */
export function registerNow(kind: NowKind, component: ComponentType<NowProps>): void {
  registry.set(kind, component);
}

export const registeredNow = (kind: NowKind) => registry.get(kind);

/** The window's footer, where the actions of the main answer stay. */
export const NowFooter = createContext<HTMLElement | null>(null);

/** Every piece: a small line on top, one title, content, actions in the footer. */
export function NowPiece({
  eyebrow,
  title,
  actions,
  children,
}: {
  eyebrow: string;
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const footer = useContext(NowFooter);
  return (
    <section className="goal-now" aria-label="Now">
      <p className="goal-now-eyebrow">{eyebrow}</p>
      <h3 className="goal-now-title" tabIndex={-1}>{title}</h3>
      {children}
      {footer && actions ? createPortal(actions, footer) : null}
    </section>
  );
}
