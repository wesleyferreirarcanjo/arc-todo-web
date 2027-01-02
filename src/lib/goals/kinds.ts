/** The names and icons of the kinds of goal. `goal` has no kind yet, so it has no entry. */
import type { IconProps } from 'arc-frontend/react';
import type { GoalKind } from '../api/goals';

export const KINDS: { value: Exclude<GoalKind, 'goal'>; label: string; icon: IconProps['name'] }[] = [
  { value: 'module', label: 'New module', icon: 'product' },
  { value: 'feature', label: 'New feature', icon: 'plus' },
  { value: 'improvement', label: 'Improvement', icon: 'arrow-up' },
  { value: 'design', label: 'Design change', icon: 'pencil' },
  { value: 'rewrite', label: 'Rewrite', icon: 'retry' },
  { value: 'upkeep', label: 'Upkeep', icon: 'wrench' },
  { value: 'bug', label: 'Bug', icon: 'bug' },
];

/** Undefined for `goal` and for a kind this version does not know: nothing is shown then. */
export const kindOf = (kind: string) => KINDS.find((entry) => entry.value === kind);
