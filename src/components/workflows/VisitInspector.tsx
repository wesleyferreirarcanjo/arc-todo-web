import { useEffect, useState } from 'react';
import { apiDownload, apiRequest } from '../../lib/api/client';
import type { Visit } from '../../lib/workflows/openPreview';
import { Button } from '../Button';
import { ErrorAlert } from '../ErrorAlert';
import { Modal } from '../Modal';

function runPath(project: string, run: string) {
  return '/projects/' + encodeURIComponent(project) + '/qa-runs/' + encodeURIComponent(run);
}

export function Frame({ project, visit, after = false, title }: {
  project: string; visit: Visit; after?: boolean; title: string;
}) {
  const ref = after ? visit.after : visit.before;
  const path = runPath(project, visit.runId) + '/artifacts/' + encodeURIComponent(ref ?? '');
  const [image, setImage] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    if (!ref) return;
    let active = true;
    let url: string | undefined;
    apiDownload(path).then(({ blob }) => {
      if (!active) return;
      if (blob.type !== 'image/png') throw new Error('Unexpected evidence format');
      url = URL.createObjectURL(blob);
      setImage({ path, url });
    }).catch(() => { if (active) setImage({ path }); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, ref]);
  if (!ref) return <span>No image recorded</span>;
  if (image?.path !== path) return <span>Loading image...</span>;
  if (!image.url) return <span>Image unavailable. Check run access.</span>;
  const g = visit.geometry;
  return <span className="wf-frame">
    <img src={image.url} alt={title} width={g?.width} height={g?.height} />
    {!after && g?.x != null && g.y != null && <i aria-label="Action position"
      style={{ left: g.x * 100 + '%', top: g.y * 100 + '%' }} />}
  </span>;
}

type Snapshot = { state: { revisionId: string; runId: string; active: boolean }; events: Visit[]; reload: boolean };
export function VisitInspector({ project, revisionId, visit, live, close }: {
  project: string; revisionId: string; visit: Visit; live?: boolean; close: () => void;
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const { signal } = controller;
    apiRequest<Snapshot>(runPath(project, visit.runId) + '/snapshot', { signal })
      .then(data => {
        if (signal.aborted) return;
        if (data.reload || !data.state.active || data.state.runId !== visit.runId || data.state.revisionId !== revisionId) throw new Error('Snapshot unavailable');
        setSnapshot(data);
      }).catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [project, revisionId, visit.runId, live, refresh]);
  const frame = live ? snapshot?.events.slice().reverse().find(e => e.runId === visit.runId && e.stepId === visit.stepId) : visit;
  return <Modal open title={live ? 'Live inspection' : 'Recorded checkpoint'} onClose={close}>
    {failed ? <ErrorAlert>Check that this run is active and you have access to it.</ErrorAlert>
      : !frame ? <p role="status">{snapshot ? 'Waiting for this step.' : 'Loading run...'}</p>
      : <>
        <h3>Before action</h3>
        <div className="wf-evidence"><Frame project={project} visit={frame} title="Before action" /></div>
        <h3>Outcome</h3>
        <p>{frame.outcome}</p>
        <div className="wf-evidence"><Frame project={project} visit={frame} after title="After action" /></div>
      </>}
    {live && <Button onClick={() => { setFailed(false); setSnapshot(undefined); setRefresh(refresh + 1); }}>Refresh</Button>}
  </Modal>;
}
