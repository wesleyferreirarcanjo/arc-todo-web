import type { RunState } from '../../lib/goals/runState';

/** Each state has its own shape. The words always stand beside it. */
export function AgentShape({ state }: { state: RunState }) {
  return <i className="goal-agent-shape" data-state={state} aria-hidden="true" />;
}

/**
 * Call before a popover closes: React puts the focus back on what had it, which is on the way out,
 * so the library's own return to the trigger is lost.
 */
export function returnFocus(trigger: HTMLElement | null) {
  if (document.activeElement?.closest('.arc-popover')) trigger?.focus({ preventScroll: true });
}
