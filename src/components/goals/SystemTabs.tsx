import { Button, Select, Tabs } from 'arc-frontend/react';
import type { GoalCard, GoalKind, GoalSystem } from '../../lib/api/goals';
import { KINDS } from '../../lib/goals/kinds';

interface SystemTabsProps {
  systems: GoalSystem[];
  /** Every goal of the project, so the counts do not change with the kind filter. */
  goals: GoalCard[];
  selected: string | null;
  onSelect: (systemId: string | null) => void;
}

export function SystemTabs({ systems, goals, selected, onSelect }: SystemTabsProps) {
  const needs = (systemId?: string) =>
    goals.filter((goal) => goal.need && (!systemId || goal.systemId === systemId)).length || undefined;
  return (
    <Tabs
      label="Systems"
      idBase="goals-system"
      selected={selected ?? 'all'}
      onSelect={(id) => onSelect(id === 'all' ? null : id)}
      tabs={[
        { id: 'all', label: 'All', count: needs() },
        ...systems.map((system) => ({ id: system.id, label: system.name, count: needs(system.id) })),
      ]}
    />
  );
}

export function StartAllReady({ onStart }: { onStart: () => void }) {
  return (
    <Button size="sm" icon="play" onClick={onStart}>
      Start all ready
    </Button>
  );
}

export type KindChoice = GoalKind | 'all';

export function KindFilter({ value, onSelect }: { value: KindChoice; onSelect: (value: KindChoice) => void }) {
  return (
    <Select
      className="goal-kind-select"
      label="Kind"
      hideLabel
      options={[{ value: 'all', label: 'All kinds' }, ...KINDS]}
      value={value}
      onSelect={(next) => onSelect(next as KindChoice)}
    />
  );
}
