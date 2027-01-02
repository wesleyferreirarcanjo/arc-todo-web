/** "New": a goal, a bug or several features, straight into the backlog (#arc-1319). */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Segmented, Select, Toast } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { fetchGoalSystems, patchGoal, type GoalKind, type GoalSystem } from '../../lib/api/goals';
import { saveGoals } from '../../lib/api/goalWindow';
import { getProjectColor } from '../../lib/color/entityColor';
import { KINDS } from '../../lib/goals/kinds';

type NewKind = 'goal' | 'bug' | 'features';

const COPY: Record<NewKind, { button: string; field: string }> = {
  goal: { button: 'Add goal', field: 'What is the goal?' },
  bug: { button: 'Report bug', field: 'What goes wrong?' },
  features: { button: 'Add features', field: 'One feature on each line' },
};
const NO_SYSTEM = 'none';
/** `goal` sends no kind: the AI picks one. A bug has its own choice above. */
const WORK = [{ value: 'goal', label: 'Let the AI decide' }, ...KINDS.filter((entry) => entry.value !== 'bug')];

export interface NewGoalDialogProps {
  open: boolean;
  onClose: () => void;
  /** Known inside a project or a system; null at "All projects", where the person says it first. */
  projectId: string | null;
  systemId?: string | null;
  onCreated?: (goalIds: string[]) => void;
}

/** Brings a new card or block to the middle once the live stream has drawn it. */
function reveal(goalId: string, tries = 20) {
  const element = document.querySelector(`[data-goal="${goalId}"]`);
  if (element) {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: still ? 'auto' : 'smooth' });
  } else if (tries > 0) setTimeout(() => reveal(goalId, tries - 1), 150);
}

export function NewGoalDialog({ open, onClose, projectId, systemId, onCreated }: NewGoalDialogProps) {
  const { projects } = useGoalsLive();
  const [chosen, setChosen] = useState('');
  const [kind, setKind] = useState<NewKind>('goal');
  const [work, setWork] = useState<GoalKind>('goal');
  const [system, setSystem] = useState(NO_SYSTEM);
  const [systems, setSystems] = useState<GoalSystem[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ orgId: string; projectId: string; ids: string[] } | null>(null);
  const wasOpen = useRef(false);

  const all = [...projects.values()].sort((a, b) => a.name.localeCompare(b.name));
  const project = projects.get(projectId ?? chosen) ?? (projectId ? undefined : all[0]);
  const orgId = project?.organizationId;
  const target = project?.projectId;
  const copy = COPY[kind];

  // A new window starts empty; a closing one keeps its words while it fades out.
  useEffect(() => {
    if (open && !wasOpen.current) {
      setKind('goal');
      setWork('goal');
      setText('');
      setError('');
      setSystem(systemId ?? NO_SYSTEM);
    }
    wasOpen.current = open;
  }, [open, systemId]);

  useEffect(() => {
    setSystems([]);
    if (!open || !orgId || !target) return undefined;
    let cancelled = false;
    fetchGoalSystems(orgId, target)
      .then((rows) => {
        if (!cancelled) setSystems(rows.filter((row) => !row.parentId));
      })
      .catch((failure: unknown) => console.error('Could not load the systems', failure));
    return () => {
      cancelled = true;
    };
  }, [open, orgId, target]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    if (!lines.length) {
      setError('Write something first');
      return;
    }
    if (!orgId || !target) return;
    setBusy(true);
    setError('');
    try {
      // ponytail: several features become one backlog goal each; the planning page (#arc-1325)
      // makes them features of the system.
      const saved = await saveGoals(
        orgId,
        target,
        (kind === 'features' ? lines : [lines.join(' ')]).map((title) => ({
          title,
          kind: kind === 'bug' ? 'bug' : kind === 'features' ? 'feature' : work,
          place: 'new',
          ...(system !== NO_SYSTEM && systems.some((s) => s.id === system) ? { systemId: system } : {}),
        })),
      );
      const ids = saved.items.map((card) => card.id);
      setAdded({ orgId, projectId: target, ids });
      onClose();
      onCreated?.(ids);
      if (ids[0]) reveal(ids[0]);
    } catch (failure) {
      console.error('Could not add to the backlog', failure);
      setError(failure instanceof Error && failure.message ? failure.message : 'Could not add. Try again.');
    } finally {
      setBusy(false);
    }
  }

  /** There is no delete for a goal: taken back, it sits in Dropped. */
  async function undo() {
    if (!added) return;
    const { orgId: org, projectId: id, ids } = added;
    setAdded(null);
    try {
      await Promise.all(ids.map((goalId) => patchGoal(org, id, goalId, { place: 'dropped' })));
    } catch (failure) {
      console.error('Could not undo', failure);
      setAdded(added);
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        title={kind === 'bug' ? 'Report a bug' : kind === 'features' ? 'Add features' : 'New goal'}
        accentColor={project ? getProjectColor({ id: project.projectId, color: project.color }) : undefined}
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" form="goal-new" variant="primary" icon="plus" busy={busy}>
              {copy.button}
            </Button>
          </>
        }
      >
        <form id="goal-new" className="goal-new" onSubmit={submit} noValidate>
          {projectId ? null : (
            <Select
              label="Project"
              options={all.map((p) => ({ value: p.projectId, label: p.name }))}
              value={target ?? ''}
              onSelect={(value) => {
                setChosen(value);
                setSystem(NO_SYSTEM);
              }}
            />
          )}
          <Segmented
            label="Kind"
            options={[
              { value: 'goal', label: 'Goal' },
              { value: 'bug', label: 'Bug' },
              { value: 'features', label: 'Several features' },
            ]}
            value={kind}
            onSelect={(value) => setKind(value as NewKind)}
          />
          {kind === 'goal' ? (
            <Select label="Kind of work" options={WORK} value={work} onSelect={(value) => setWork(value as GoalKind)} />
          ) : null}
          {systems.length ? (
            <Select
              label="System"
              options={[{ value: NO_SYSTEM, label: 'Not placed yet' }, ...systems.map((s) => ({ value: s.id, label: s.name }))]}
              value={system}
              onSelect={setSystem}
            />
          ) : null}
          {kind === 'features' ? (
            <Field
              as="textarea"
              rows={4}
              label={copy.field}
              value={text}
              error={error || undefined}
              data-autofocus=""
              onChange={(event) => {
                setText(event.currentTarget.value);
                setError('');
              }}
            />
          ) : (
            <Field
              key="one"
              label={copy.field}
              value={text}
              error={error || undefined}
              data-autofocus=""
              onChange={(event) => {
                setText(event.currentTarget.value);
                setError('');
              }}
            />
          )}
        </form>
      </Dialog>
      <Toast
        open={Boolean(added)}
        message="Added to the backlog"
        actionLabel="Undo"
        onAction={() => void undo()}
        onDismiss={() => setAdded(null)}
      />
    </>
  );
}
