import { useEffect, useState } from 'react';
import { apiDownload } from '../../lib/api/client';
import { finished, timeline } from '../../lib/workflows/runStream';
import type { InspectionState, Visit } from '../../lib/workflows/openPreview';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import { Modal } from '../Modal';

function runPath(project: string, run: string) {
  return '/projects/' + encodeURIComponent(project) + '/qa-runs/' + encodeURIComponent(run);
}

const omissions = new Map(Object.entries({
  expired: 'Image expired', off: 'Capture was off', 'failures-only': 'Only failures were recorded',
  unavailable: 'Capture unavailable', interrupted: 'Capture interrupted', 'masking-failed': 'Could not hide private fields',
  'too-large': 'Image too large', denied: 'Capture denied', unapproved: 'Page not approved',
  production: 'Capture disabled in production', 'storage-full': 'Storage limit reached', 'invalid-frame': 'Invalid image',
}));

export function Thumbnail({ project, state, maskedImageRef }: {
  project: string; state: InspectionState; maskedImageRef?: string;
}) {
  const visit = state.visits?.slice().reverse().find(v => v.before || (v.action === 'navigate' && v.after));
  if (visit) return <Frame project={project} visit={visit} after={visit.action === 'navigate' && !!visit.after}
    title={state.title} thumbnail />;
  if (state.resultVisit?.after)
    return <Frame project={project} visit={state.resultVisit} after title={state.title} thumbnail />;
  const src = state.thumbnailUrl || (maskedImageRef && '/' + maskedImageRef);
  return src ? <img loading="lazy" src={src} alt="" /> : <span>No image recorded</span>;
}

export function Frame({ project, visit, after = false, title, thumbnail }: {
  project: string; visit: Visit & { captureReason?: string }; after?: boolean; title: string; thumbnail?: boolean;
}) {
  const ref = after ? visit.after : visit.before;
  const path = runPath(project, visit.runId) + '/artifacts/' + encodeURIComponent(ref ?? '');
  const [image, setImage] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    if (!ref) return;
    const controller = new AbortController();
    let url: string | undefined;
    apiDownload(path, controller.signal).then(({ blob }) => {
      if (controller.signal.aborted) return;
      if (blob.type !== 'image/png') throw new Error('Unexpected evidence format');
      url = URL.createObjectURL(blob);
      setImage({ path, url });
    }).catch(() => { if (!controller.signal.aborted) setImage({ path }); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, ref]);
  if (!ref) return <span role="status">{omissions.get(visit.captureReason ?? '') ?? 'No image recorded'}</span>;
  if (image?.path !== path) return <span role="status">Loading image...</span>;
  if (!image.url) return <span role="status">Image expired or unavailable. Check run access.</span>;
  if (thumbnail) return <img src={image.url} alt="" />;
  const g = visit.geometry;
  return <span className="wf-frame">
    <img src={image.url} alt={title} width={g?.width} height={g?.height} />
    {!after && g?.x != null && g.y != null && <i aria-label="Action position"
      style={{ left: g.x * 100 + '%', top: g.y * 100 + '%' }} />}
  </span>;
}

export function VisitInspector({ project, revisionId, visit, live, close }: {
  project: string; revisionId: string; visit: Visit; live?: boolean; close: () => void;
}) {
  const [recorded, setRecorded] = useState<Visit>();
  const [status, setStatus] = useState('Loading run...');
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const { signal } = controller;
    timeline(runPath(project, visit.runId), signal, ({ state, events }) => {
      if (signal.aborted) return;
      if (state?.runId !== visit.runId || state.revisionId !== revisionId) throw new Error('Run mismatch');
      const match = events.slice().reverse().find(e => e.runId === visit.runId && e.stepId === visit.stepId);
      if (match) setRecorded({ ...match, order: match.seq });
      const ended = !state.active || finished(state);
      setStatus(ended ? 'Run ended without recording this step.' : 'Waiting for this step.');
      if (ended) controller.abort();
    }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [project, revisionId, visit.runId, visit.stepId, live, refresh]);
  const frame = live ? recorded : visit;
  return <Modal open title={live ? 'Live inspection' : 'Recorded checkpoint'} onClose={close}>
    {failed ? <ErrorAlert>Could not load run updates. Check your access and retry.</ErrorAlert>
      : !frame ? <p role="status">{status}</p>
      : <>
        <h3>Before action</h3>
        <div className="wf-evidence"><Frame project={project} visit={frame} title="Before action" /></div>
        <h3>Outcome</h3>
        <p role="status">{frame.outcome}</p>
        <div className="wf-evidence"><Frame project={project} visit={frame} after title="After action" /></div>
      </>}
    {failed && <Button onClick={() => { setFailed(false); setStatus('Loading run...'); setRefresh(refresh + 1); }}>Retry</Button>}
  </Modal>;
}
