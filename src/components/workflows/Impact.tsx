import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api/client';
import { getRevision } from '../../lib/workflows/library';
import { Button } from 'arc-frontend/react';
import { ErrorAlert } from '../ErrorAlert';

type Change = {
  impactId: string;
  stage: 'development' | 'deployment' | 'rollback';
  sourceRevision: string;
  buildRef: string | null;
  ref: string;
  before: string;
  after: string | null;
  steps: { id: string; screenId: string; expected: string[] }[];
};
type Report = {
  environmentRef: string;
  deployedBuild: string | null;
  changes: Change[];
  uncoveredScreens: string[];
};

const base = (project: string) => '/projects/' + encodeURIComponent(project) + '/workflows/';

export function useImpact(project: string, workflow: string, version: number, build: string | null,
  active: boolean) {
  const [result, setResult] = useState<{ key: string; report?: Report; pending?: boolean; revision?: Awaited<ReturnType<typeof getRevision>> }>();
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([project, workflow, version, build, attempt]);
  useEffect(() => {
    if (!active) { setResult(undefined); return; }
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const revision = await getRevision(project, workflow, version, signal);
      if (signal.aborted) return;
      setResult({ key, revision, pending: true });
      const { environmentRef } = revision.draft;
      const query = new URLSearchParams({ environmentRef });
      if (build) query.set('buildRef', build);
      const path = base(project) + encodeURIComponent(workflow) + '/revisions/' + version + '/impact?' + query;
      const report = await apiRequest<Report>(path, { signal });
      if (!signal.aborted) setResult({ key, report, revision });
    }
    load().catch(() => {
      if (!signal.aborted) setResult(prev => ({ key, revision: prev?.key === key ? prev.revision : undefined }));
    });
    return () => controller.abort();
  }, [active, project, workflow, version, build, key]);
  const report = result?.key === key ? result.report : undefined;
  const status = result?.key !== key || result.pending ? <p role="status">Checking changes...</p>
    : !report && <ErrorAlert>Could not check changes. <Button variant="primary" onClick={() => retry(attempt + 1)}>Retry</Button></ErrorAlert>;
  return { report, status, revision: result?.key === key ? result.revision : undefined };
}

export function changeFor(report: Report | undefined, state: { screenId: string; stepIds?: string[] }) {
  for (const change of report?.changes ?? []) {
    const step = change.steps.find(s => s.screenId === state.screenId && state.stepIds?.includes(s.id));
    if (step) return { change, step };
  }
}

function Recommendation({ projectId, id }: { projectId: string; id: string }) {
  const [note, setNote] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function request() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await apiRequest<{ draft: string | null }>(base(projectId) + 'impact/' + encodeURIComponent(id) + '/recommend');
      setNote(result.draft || 'No recommendation available.');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button variant="link" aria-disabled={busy} busy={busy} onClick={request}>{busy ? 'Requesting...' : 'Request recommendation'}</Button>
    <ErrorAlert>{failed && 'Could not load the recommendation. Try again.'}</ErrorAlert>
    <p role="status">{note}</p>
  </>;
}

export function Impact({ projectId, impact, stepId }: { projectId: string; impact: Report; stepId: string }) {
  const changes = impact.changes.filter(c => c.steps.some(s => s.id === stepId));
  if (!changes.length) return <p>No changes for this step.</p>;
  const screen = changes[0].steps.find(s => s.id === stepId)!.screenId;
  return <section className="wf-impact">
    <small>Affected by a change</small>
    <p>{impact.environmentRef} · Current build {impact.deployedBuild ?? 'unavailable'}</p>
    {impact.uncoveredScreens.includes(screen) && <p>No verified screen evidence for this build.</p>}
    {changes.map(c => <div key={JSON.stringify([stepId, c.impactId, c.ref, c.before])}>
      <p><strong>{c.ref} {c.after === null ? 'removed' : 'changed'}</strong></p>
      <p>{c.stage === 'development' ? 'In development · ' + c.sourceRevision
        : (c.stage === 'rollback' ? 'Rolled back to ' : 'Deployed · ') + c.buildRef}</p>
      <p>{c.before} → {c.after ?? 'Removed'}</p>
      <Recommendation projectId={projectId} id={c.impactId} />
    </div>)}
  </section>;
}
