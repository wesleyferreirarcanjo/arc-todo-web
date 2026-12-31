import { Button, Tabs } from 'arc-frontend/react';
import type { GoalCard, GoalSystem } from '../../lib/api/goals';

interface SystemTabsProps {
  systems: GoalSystem[];
  /** Every goal of the project, so the counts do not change with "Bugs only". */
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

export function BugsOnly({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <Button variant="quiet" icon="bug" pressed={pressed} onClick={onToggle}>
      Bugs only
    </Button>
  );
}
