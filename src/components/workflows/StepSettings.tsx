import { useState } from 'react';
import { ApiError } from '../../lib/api/client';
import {
  saveRevision,
  type WorkflowRevision,
  type WorkflowStep,
} from '../../lib/workflows/library';
import { Button } from 'arc-frontend/react';
import { Select } from '../Select';
import { ErrorAlert } from '../ErrorAlert';
import './settings.css';

interface Props {
  revision: WorkflowRevision;
  stepId: string;
  onCancel: () => void;
  onSaved: (value: WorkflowRevision) => void;
  onReload: () => void;
}
export function StepSettings(props: Props) {
  const step = props.revision.draft.steps.find((s) => s.id === props.stepId);
  return step ? (
    <Editor
      key={JSON.stringify([
        props.revision.workflowId,
        props.revision.revision,
        step.id,
      ])}
      {...props}
      step={step}
    />
  ) : (
    <ErrorAlert>
      Step unavailable. <Button variant="primary" onClick={props.onCancel}>Go back</Button>
    </ErrorAlert>
  );
}
function Editor({
  revision,
  step,
  onCancel,
  onSaved,
  onReload,
}: Props & { step: WorkflowStep }) {
  const { draft } = revision;
  const screen = draft.screens.find((s) => s.id === step.screenId);
  const next = draft.edges.find((e) => e.from === step.id);
  const destination = draft.steps.find((s) => s.id === next?.to);
  const [target, setTarget] = useState(step.target);
  const [expected, setExpected] = useState(step.outcome.expected.join('\n'));
  const [policy, setPolicy] = useState(step.onTargetChange ?? 'stop');
  const [clef, setClef] = useState(step.includeInClef ?? false);
  const pin = draft.expectedFailure;
  const pinned = pin?.stepId === step.id;
  const [control, setControl] = useState(pinned);
  const [condition, setCondition] = useState(pinned ? pin.errorCode : 'api-check' as const);
  const [observed, setObserved] = useState(pinned ? pin.observedValue ?? '' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  async function save() {
    if (busy) return;
    if (!target.trim() || !expected.trim()) {
      setError('Enter a target and expected state.');
      return;
    }
    setBusy(true);
    setError('');
    const updated = {
      ...step,
      target: target.trim(),
      outcome: {
        ...step.outcome,
        expected: expected
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      },
      onTargetChange: policy,
      includeInClef: clef,
    };
    try {
      const saved = await saveRevision(
        revision.projectId,
        revision.workflowId,
        revision.revision,
        {
          ...draft,
          expectedFailure: control
            ? {
                stepId: step.id,
                errorCode: condition,
                ...(condition === 'missing' ? {} : { observedValue: observed.trim() }),
              }
            : pinned ? undefined : pin,
          steps: draft.steps.map((s) => (s.id === step.id ? updated : s)),
        },
      );
      onSaved(saved);
    } catch (e) {
      const stale = e instanceof ApiError && e.status === 409;
      setConflict(stale);
      setError(
        stale
          ? 'A newer revision exists. Reload to discard these edits.'
          : e instanceof ApiError && e.status === 403
            ? 'Ask a project owner for editing access.'
            : 'Draft could not save. Check your changes and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wf-settings">
      <h1>{step.target}</h1>
      <div>
        {draft.journey}  /  Step {draft.steps.indexOf(step) + 1}  /  Revision{' '}
        {revision.revision}
      </div>
      <div className="wf-detail">
        <section>
          <small>{step.screenId}  /  Reference screen</small>
          {screen?.maskedImageRef ? (
            <img src={'/' + screen.maskedImageRef} alt={screen.description} />
          ) : (
            <p>{screen?.description ?? 'No reference image saved.'}</p>
          )}
          <h2>Expected page</h2>
          <p>
            {draft.screens.find((s) => s.id === destination?.screenId)
              ?.description ?? step.outcome.expected.join(' ')}
          </p>
          <details>
            <summary>Conditions and assertions</summary>
            <p>Before　{step.preconditions.join(' · ') || 'None'}</p>
            <p>Expected　{step.outcome.expected.join(' · ')}</p>
            <p>Forbidden　{step.outcome.forbidden.join(' · ')}</p>
            <p>Deadline　{step.outcome.deadlineMs} ms</p>
          </details>
        </section>
        <form
          aria-busy={busy}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h2>Step settings</h2>
          <label>
            Target
            <input
              required
              disabled={busy}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <label>
            Expected state
            <textarea
              required
              rows={Math.max(1, expected.split('\n').length)}
              disabled={busy}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
            />
          </label>
          <div>
            When the target changes
            <Select
              disabled={busy}
              aria-label="When the target changes"
              value={policy}
              onChange={(v) => setPolicy(v === 'manual' ? 'manual' : 'stop')}
              options={[
                { value: 'stop', label: 'Stop this branch' },
                { value: 'manual', label: 'Request manual review' },
              ]}
            />
          </div>
          <label className="wf-clef">
            <input
              type="checkbox"
              disabled={busy}
              checked={clef}
              onChange={(e) => setClef(e.target.checked)}
            />
            Include in Clef evaluation
          </label>
          <p>
            Use the saved page description only when Clef is enabled for the
            run.
          </p>
          {step.action !== 'fail' && step.action !== 'manual' && <>
            <label className="wf-clef">
              <input type="checkbox" checked={control} disabled={busy}
                onChange={(e) => setControl(e.target.checked)} />
              Expect failure at {step.id}
            </label>
            {pin && !pinned && <p>Enabling this replaces the expected failure at {pin.stepId}.</p>}
            {control && <>
              <div>
                Failure condition
                <Select aria-label="Failure condition" disabled={busy} value={condition}
                  onChange={(value) => {
                    setCondition(value === 'missing' || value === 'text' ? value : 'api-check');
                    setObserved('');
                  }}
                  options={[
                    { value: 'api-check', label: 'HTTP status' },
                    { value: 'text', label: 'Text mismatch' },
                    { value: 'missing', label: 'Missing target' },
                  ]}
                />
              </div>
              {condition !== 'missing' && <label>
                {condition === 'api-check' ? 'Expected failure status' : 'Expected failure text'}
                <input required disabled={busy} value={observed} autoComplete="off"
                  inputMode={condition === 'api-check' ? 'numeric' : 'text'}
                  maxLength={condition === 'api-check' ? 3 : 120}
                  pattern={condition === 'api-check' ? '[1-5][0-9]{2}' : undefined}
                  onChange={(e) => setObserved(e.target.value)} />
              </label>}
            </>}
          </>}
          <p className="wf-note">
            Changes create a draft for replay verification.
          </p>
          <ErrorAlert>
            {error && (
              <>
                {error}{' '}
                {conflict && (
                  <Button variant="link" onClick={onReload}>
                    Reload
                  </Button>
                )}
              </>
            )}
          </ErrorAlert>
          <footer>
            <Button variant="quiet" disabled={busy} onClick={onCancel}>
              Cancel
            </Button>
            <Button variant="primary" disabled={busy} type="submit">
              {busy ? 'Saving…' : 'Save draft'}
            </Button>
          </footer>
        </form>
      </div>
    </section>
  );
}
