/** Every project with where it stands, and the window that brings one over to goals (#arc-1346). Admin only. */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ConfirmDialog, Dialog, Notice, Skeleton } from 'arc-frontend/react';
import { loadProjectStates, useProjectStates } from '../hooks/useProjectStates';
import {
  fetchSwitchState,
  previewImport,
  runImport,
  switchGoals,
  undoImport,
  type ImportReport,
  type ListedCard,
  type ProjectState,
  type SwitchState,
} from '../lib/api/goalSwitch';
import { getProjectColor } from '../lib/color/entityColor';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import '../styles/goal-move.css';

const day = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const stateOf = (project: ProjectState) =>
  project.goalsSince
    ? { id: 'goals', label: `On goals since ${day(project.goalsSince)}` }
    : project.broughtOver
      ? { id: 'ready', label: 'Brought over, not switched' }
      : { id: 'old', label: 'Old board' };

export function GoalMovePage() {
  const states = useProjectStates();
  const [failed, setFailed] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const reload = useCallback(() => {
    setFailed('');
    loadProjectStates(true).catch((error: unknown) => {
      console.error('Could not load the projects', error);
      setFailed(userMessage(error, WEB_ERROR.LOAD, { thing: 'projects' }));
    });
  }, []);
  useEffect(reload, [reload]);

  const open = states?.find((row) => row.projectId === openId) ?? null;
  const rows = states ? [...states].sort((a, b) => a.name.localeCompare(b.name)) : [];

  return (
    <div className="page-shell goal-move-page">
      <header className="page-header">
        <Link to="/goals" data-variant="link" className="arc-btn hub-back-link">
          Goals
        </Link>
        <h1>Move projects</h1>
        {states ? (
          <p className="page-subtitle">
            {states.filter((row) => row.goalsSince).length} of {states.length} on goals
          </p>
        ) : null}
      </header>

      {failed ? (
        <Notice tone="danger" title={failed}>
          <Button size="sm" icon="retry" onClick={reload}>
            Retry
          </Button>
        </Notice>
      ) : null}
      {!states && !failed ? (
        <p className="status-message" role="status">
          Loading projects...
        </p>
      ) : null}

      <ul className="goal-move-list">
        {rows.map((project) => (
          <li key={project.projectId}>
            <span className="goal-move-dot" style={{ background: getProjectColor({ id: project.projectId, color: project.color }) }} />
            <span className="goal-move-name">
              {project.name} <small>{project.acronym}</small>
            </span>
            <span className="goal-move-state" data-state={stateOf(project).id}>
              {stateOf(project).label}
            </span>
            <Button size="sm" aria-label={`Open ${project.name}`} onClick={() => setOpenId(project.projectId)}>
              Open
            </Button>
          </li>
        ))}
      </ul>

      <Dialog open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.name ?? 'Project'} className="goal-move-dialog">
        {open ? <MoveProject key={open.projectId} project={open} onChanged={reload} /> : null}
      </Dialog>
    </div>
  );
}

function Cards({ cards }: { cards: ListedCard[] }) {
  return (
    <ul className="goal-move-cards">
      {cards.map((card) => (
        <li key={card.taskId}>
          <Link to={`/board?task=${card.taskId}`} target="_blank" rel="noreferrer" className="text-link">
            {card.displayId}
          </Link>{' '}
          {card.title}
          <small>{card.why}</small>
        </li>
      ))}
    </ul>
  );
}

/** The preview, the run, the switch and the undo of one project. */
function MoveProject({ project, onChanged }: { project: ProjectState; onChanged: () => void }) {
  const [data, setData] = useState<{ report: ImportReport; state: SwitchState } | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState('');
  const [leaving, setLeaving] = useState(false);

  const read = useCallback(async () => {
    const [report, state] = await Promise.all([previewImport(project), fetchSwitchState(project)]);
    setData({ report, state });
  }, [project.organizationId, project.projectId]);

  useEffect(() => {
    read().catch((error: unknown) => {
      console.error('Could not read the project', error);
      setProblem(userMessage(error, WEB_ERROR.LOAD, { thing: project.name }));
    });
  }, [read]);

  async function act(name: string, call: () => Promise<string>) {
    setBusy(name);
    setProblem('');
    setDone('');
    try {
      setDone(await call());
    } catch (error) {
      console.error(`Could not ${name}`, error);
      setProblem(userMessage(error, WEB_ERROR.SAVE, { thing: project.name }));
    }
    // Read again also after a refusal: the reason is in the list.
    try {
      await read();
    } catch (error) {
      console.error('Could not read the project again', error);
    }
    onChanged();
    setBusy('');
  }

  if (!data) {
    return problem ? (
      <Notice tone="danger" title={problem} />
    ) : (
      <div className="goal-move-body" aria-busy="true" aria-label="Loading the preview">
        <Skeleton width="60%" height="1.25rem" />
        <Skeleton width="90%" height="1rem" />
      </div>
    );
  }

  const { report, state } = data;
  const onGoals = Boolean(state.goalsSince);
  return (
    <div className="goal-move-body">
      {problem ? <Notice tone="danger" title={problem} /> : null}
      <p className="goal-move-result" role="status">
        {done}
      </p>

      <section>
        <h3>Old cards</h3>
        <dl className="goal-move-counts">
          {(
            [
              ['Cards', report.cards],
              ['Goals', report.goals],
              ['Jobs', report.jobs],
              ['Archived', report.archived],
              ['Waiting for a check', report.waitingForCheck],
              ['To bring over', state.toBring],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {report.unclearTotal ? (
          <details>
            <summary>Unclear cards ({report.unclearTotal})</summary>
            <Cards cards={report.unclear} />
          </details>
        ) : null}
        <div className="goal-move-actions">
          {state.toBring ? (
            <Button
              variant="primary"
              disabled={Boolean(busy)}
              onClick={() =>
                void act('bring the cards over', async () => {
                  const result = await runImport(project);
                  return `${result.changed} cards brought over`;
                })
              }
            >
              {busy === 'bring the cards over' ? 'Bringing over...' : 'Bring cards over'}
            </Button>
          ) : null}
          {state.importId && !onGoals ? (
            <Button
              variant="quiet"
              icon="retry"
              disabled={Boolean(busy)}
              onClick={() =>
                void act('undo the import', async () => {
                  const result = await undoImport(project, state.importId!);
                  return `${result.restored} cards put back, ${result.kept} kept because they changed since`;
                })
              }
            >
              Undo the last import
            </Button>
          ) : null}
        </div>
      </section>

      <section>
        <h3>Switch</h3>
        <dl className="goal-move-counts">
          <div>
            <dt>Open cards before</dt>
            <dd>{state.cardsBefore}</dd>
          </div>
          <div>
            <dt>Open goals now</dt>
            <dd>{state.goalsAfter}</dd>
          </div>
        </dl>
        {state.missing.length ? (
          <details open={!onGoals}>
            <summary>{onGoals ? 'To look at' : 'Missing'} ({state.missing.length})</summary>
            <Cards cards={state.missing} />
          </details>
        ) : null}
        <div className="goal-move-actions">
          {onGoals ? (
            <Button disabled={Boolean(busy)} onClick={() => setLeaving(true)}>
              Go back to the old board
            </Button>
          ) : (
            <Button
              variant={state.toBring ? 'secondary' : 'primary'}
              disabled={Boolean(busy) || state.missing.length > 0}
              onClick={() =>
                void act('switch to goals', async () => {
                  await switchGoals(project, true);
                  return `${project.name} is on goals`;
                })
              }
            >
              {busy === 'switch to goals' ? 'Switching...' : 'Use goals in this project'}
            </Button>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={leaving}
        title="Go back to the old board"
        description={`${project.name} leaves Goals. Nothing is lost.`}
        confirmLabel="Go back"
        onConfirm={() => {
          setLeaving(false);
          void act('go back', async () => {
            await switchGoals(project, false);
            return `${project.name} is on the old board`;
          });
        }}
        onCancel={() => setLeaving(false)}
      />
    </div>
  );
}
