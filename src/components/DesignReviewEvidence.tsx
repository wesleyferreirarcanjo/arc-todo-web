import { useEffect, useState } from 'react';
import { Button, Dialog, Notice, Pressable } from 'arc-frontend/react';
import { apiDownload, apiRequest } from '../lib/api/client';

interface Occurrence {
  findingId: string;
  auditId: string;
  path: string;
  width: number;
  height: number;
  state: string;
  hasReference: boolean;
  rationale: string;
  uncertainty: string;
  persona: string;
  locale: string;
  theme: string;
}
interface Review {
  reviewOnly: true;
  findingId: string;
  revision: number;
  componentScope: boolean;
  occurrences: Occurrence[];
  evidenceRefs: { reference?: string };
  reviewFacts: {
    elementKey: string; kind: string; expected: string; observed: string;
    rationale: string; uncertainty: string;
  };
  reviewDecision?: { decision: string; revision: number; findingId: string };
}
const choices = {
  approve_correction: 'Approve correction',
  keep_intentional: 'Keep as intentional',
  ignore_occurrence: 'Ignore here',
  propose_rule: 'Propose rule',
};
const captions = { overview: 'Marked page', crop: 'Selected crop', reference: 'Reference' };
type Image = { src: string; label: string };
type Props = { organizationId: string; projectId: string; taskId: string };

export function DesignReviewEvidence({ organizationId, projectId, taskId }: Props) {
  const [review, setReview] = useState<Review>();
  const [selected, setSelected] = useState('');
  const [images, setImages] = useState<Image[]>([]);
  const [preview, setPreview] = useState<Image>();
  const [component, setComponent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [message, setMessage] = useState('');
  const base = `/projects/${projectId}/generation/design-audit`;
  const item = review?.occurrences.find(o => o.findingId === (selected || review.findingId));

  useEffect(() => {
    let active = true;
    apiRequest<Review>(`/organizations/${organizationId}/projects/${projectId}/tasks/${taskId}`)
      .then(data => {
        if (!data.reviewOnly || !data.reviewFacts) throw Error('Missing review');
        if (active) setReview(data);
      })
      .catch(() => { if (active) setError('Review unavailable. Check access and reload.'); });
    return () => { active = false; };
  }, [organizationId, projectId, taskId, refresh]);

  useEffect(() => {
    if (!item || !review) return;
    const controller = new AbortController();
    const urls: string[] = [];
    const views = (item.hasReference ?? review.evidenceRefs.reference) ? ['overview','crop','reference'] : ['overview','crop'];
    Promise.all(views.map(view => apiDownload(
      `${base}/evidence/${item.auditId}/${item.findingId}/${view}`, controller.signal,
    ))).then(files => {
      if (controller.signal.aborted) return;
      setImages(files.map(({ blob }, index) => {
        const src = URL.createObjectURL(blob);
        urls.push(src);
        return { src, label: captions[views[index] as keyof typeof captions] };
      }));
    }).catch(() => {
      if (!controller.signal.aborted) setError('Evidence expired or unavailable. Request an approved recapture.');
    });
    return () => {
      controller.abort();
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [base, item, review]);

  function reset() {
    setImages([]);
    setError('');
    setComponent(false);
    setReview(undefined);
    setSelected('');
    setRefresh(n => n + 1);
  }

  async function decide(decision: keyof typeof choices) {
    if (!review || !item || busy) return;
    setBusy(true);
    try {
      await apiRequest(`${base}/review`, {
        method: 'POST',
        body: { findingId: item.findingId, expectedRevision: review.revision, decision,
          scope: component && decision !== 'ignore_occurrence' ? 'component' : 'occurrence',
          requestId: crypto.randomUUID() },
      });
      setMessage(`Recorded “${choices[decision]}”.`);
      reset();
    } catch {
      setError('Decision unavailable. Reload and check the latest evidence.');
    } finally {
      setBusy(false);
    }
  }

  const facts = review?.reviewFacts;
  const last = review?.reviewDecision;
  return (
    <section className="task-details-section task-design-review">
      <h4>Review only</h4>
      <p>Corrections need a separate task. Proposed rules need approval.</p>
      {message && <p role="status">{message}</p>}
      {error ? (
        <>
          <Notice tone="danger" title={error} />
          <Button size="sm" onClick={reset}>Reload</Button>
        </>
      ) : review && !item ? <p>No pending occurrences.</p> : !images.length || !facts || !item ? (
        <p role="status">Loading evidence…</p>
      ) : (
        <>
          <div className="task-design-review-images">
            {images.map(image => (
              <Pressable key={image.label} onClick={() => setPreview(image)} aria-label={`Preview ${image.label}`}>
                <img src={image.src} alt={`${image.label} for ${facts.elementKey}`} />
                {image.label}
              </Pressable>
            ))}
          </div>
          <p><strong>{facts.elementKey}</strong> · {facts.kind === 'measured' ? 'Measured' : 'Suggested'} · {item.state}</p>
          <p>Expected {facts.expected}. Observed {facts.observed}. {item.rationale ?? facts.rationale} {item.uncertainty ?? facts.uncertainty}</p>
          <p>{item.persona} · {item.theme} · {item.locale}</p>
          <h4>Affected occurrences ({review.occurrences.length})</h4>
          <div className="task-design-review-locations">
            {review.occurrences.map(o => (
              <Button key={o.findingId} size="sm" pressed={item.findingId === o.findingId} disabled={busy}
                onClick={() => {
                  if (item !== o) { setImages([]); setSelected(o.findingId); setComponent(false); }
                }}>
                {o.path} · {o.width} × {o.height}
              </Button>
            ))}
          </div>
          {last?.findingId === item.findingId && last.revision === review.revision ? (
            <p>Recorded decision · {choices[last.decision as keyof typeof choices]}</p>
          ) : (
            <>
              {review.componentScope && (
                <div className="task-details-title-edit-actions">
                  <Button size="sm" pressed={!component} disabled={busy} onClick={() => setComponent(false)}>This occurrence</Button>
                  <Button size="sm" pressed={component} disabled={busy} onClick={() => setComponent(true)}>Matching component</Button>
                </div>
              )}
              <div className="task-details-title-edit-actions">
                {(Object.keys(choices) as (keyof typeof choices)[]).map(key =>
                  (key !== 'ignore_occurrence' || !component) && (
                    <Button key={key} size="sm" disabled={busy} onClick={() => void decide(key)}>{choices[key]}</Button>
                  ))}
              </div>
            </>
          )}
        </>
      )}
      <Dialog open={!!preview} onClose={() => setPreview(undefined)} title={preview?.label ?? 'Evidence'}
        className="task-qa-evidence-lightbox-modal">
        {preview && <img src={preview.src} alt={preview.label} className="task-qa-evidence-lightbox-img" />}
      </Dialog>
    </section>
  );
}
