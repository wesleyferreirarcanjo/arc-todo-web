import { useState } from 'react';
import { Button, Checkbox, Dialog, Field, Notice, Select } from 'arc-frontend/react';
import { Frame } from './VisitInspector';
import { exportBranch, type Recorded } from '../../lib/workflows/runStream';

export function History({
  project,
  path,
  events,
  selected,
  select,
  close,
}: {
  project: string;
  path: string;
  events: Recorded[];
  selected?: Recorded;
  select: (seq: number) => void;
  close: () => void;
}) {
  const [persona, setPersona] = useState('');
  const [outcome, setOutcome] = useState('');
  const [band, setBand] = useState('');
  const [density, setDensity] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const filtered = events.filter(
    (e) =>
      (!persona || e.persona === persona) &&
      (!outcome || e.outcome === outcome) &&
      (!band || e.evaluation?.band === band),
  );
  const selectedIndex = filtered.findIndex((e) => e.seq === selected?.seq);
  function filter(label: string, value: string, set: (s: string) => void, items: (string | undefined)[], first = false) {
    return (
      <Select
        label={label}
        value={value}
        onSelect={set}
        data-autofocus={first || undefined}
        options={[
          { value: '', label: 'All' },
          ...Array.from(new Set(items)).flatMap((v) => (v ? [{ value: v, label: v }] : [])),
        ]}
      />
    );
  }
  async function download(branch: string) {
    setBusy(true);
    try {
      setMessage(await exportBranch(path, branch));
    } catch {
      setMessage('Could not export. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.geometry?.x != null) counts.set(e.stepId, (counts.get(e.stepId) ?? 0) + 1);
  }
  return (
    <Dialog
      open
      title="Recorded actions"
      onClose={close}
      footer={<Button variant="primary" onClick={close}>Close history</Button>}
    >
      <div className="run-history">
        {filter(
          'Persona',
          persona,
          setPersona,
          events.map((e) => e.persona),
          true,
        )}
        {filter(
          'Outcome',
          outcome,
          setOutcome,
          events.map((e) => e.outcome),
        )}
        {filter(
          'Confidence',
          band,
          setBand,
          events.map((e) => e.evaluation?.band),
        )}
        <Checkbox label="Interaction density" checked={density} onChange={(e) => setDensity(e.target.checked)} />
        {filtered.length ? (
          <>
            <Field
              label="Visit"
              type="range"
              min={selectedIndex < 0 ? -1 : 0}
              max={filtered.length - 1}
              value={selectedIndex}
              aria-valuetext={selectedIndex < 0 ? 'Select a visit' : String(selected?.seq)}
              onChange={(e) => select(filtered[e.target.valueAsNumber].seq)}
            />
            <div className="run-visits">
              {filtered.map((e) => (
                <Button
                  key={e.seq}
                  aria-pressed={selected?.seq === e.seq}
                  variant="quiet"
                  onClick={() => select(e.seq)}
                >
                  {e.seq} · {e.stepId} · {e.persona} · {e.outcome}
                  {density && ' · ' + (counts.get(e.stepId) ?? 0) + ' clicks'}
                </Button>
              ))}
            </div>
          </>
        ) : (
          <p>No matching visits</p>
        )}
        {selected && selectedIndex >= 0 && (
          <section>
            <h3>
              {selected.stepId} · {selected.action} · {selected.outcome}
            </h3>
            <p>
              {selected.persona} · {new Date(selected.at).toLocaleTimeString()} {selected.errors?.join(', ')}
            </p>
            {[false, true].map((after) => (
              <div key={[selected.runId, selected.branchId, selected.attemptId, selected.seq, after].join(':')}>
                <p>
                  {after ? 'After' : 'Before'} · {after ? selected.resultState : selected.sourceState}
                </p>
                <Frame
                  project={project}
                  visit={{ ...selected, order: selected.seq }}
                  after={after}
                  title={after ? 'Action result' : 'Original action'}
                />
              </div>
            ))}
            <Button disabled={busy} onClick={() => download(selected.branchId)}>
              Export regression
            </Button>
            {message && <Notice tone="danger" title={message} />}
          </section>
        )}
      </div>
    </Dialog>
  );
}
