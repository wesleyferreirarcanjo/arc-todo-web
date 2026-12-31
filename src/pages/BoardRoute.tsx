/** `/board`: the old board, unless the address now belongs to Goals. */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState } from 'arc-frontend/react';
import { loadProjectStates, useProjectStates } from '../hooks/useProjectStates';
import { fetchCardAddress } from '../lib/api/goalSwitch';
import { boardTarget, type BoardTarget } from '../lib/goals/oldLinks';
import { AllTasksBoardPage } from './AllTasksBoardPage';

export function BoardRoute() {
  const [params, setParams] = useSearchParams();
  const states = useProjectStates();
  const key = ['task', 'projectId', 'old'].map((name) => params.get(name) ?? '').join('|');
  const [decided, setDecided] = useState<{ key: string; target: BoardTarget } | null>(null);

  useEffect(() => {
    let active = true;
    void boardTarget(params, loadProjectStates, fetchCardAddress).then((target) => {
      if (active) setDecided({ key, target });
    });
    return () => {
      active = false;
    };
    // `key` stands for the parts of `params` that decide.
  }, [key]);

  const onGoals = useMemo(
    () => new Set(states?.filter((row) => row.goalsSince).map((row) => row.projectId)),
    [states],
  );
  const current = decided?.key === key ? decided.target : null;

  // Closing a card opened on the old board stays on the old board.
  useEffect(() => {
    if (current?.kind !== 'board' || !params.has('task') || params.has('old') || !onGoals.size) return;
    const next = new URLSearchParams(params);
    next.set('old', '1');
    setParams(next, { replace: true });
  }, [current, params, setParams, onGoals]);

  if (current?.kind === 'goals') return <Navigate to={current.to} replace />;
  if (current?.kind === 'gone') {
    return (
      <div className="page-shell">
        <EmptyState
          icon="tasks"
          title="This card was deleted, or you cannot open its project"
          action={<Button onClick={() => setParams({}, { replace: true })}>Open the board</Button>}
        />
      </div>
    );
  }
  // While a new address is read, a board already on the screen stays.
  if (!current && decided?.target.kind !== 'board') {
    return (
      <p className="status-message" role="status">
        Opening...
      </p>
    );
  }
  return <AllTasksBoardPage onGoals={onGoals} />;
}
