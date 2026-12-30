import { useRef, useState } from 'react';
import { Button, Checkbox, Dialog, Notice, Segmented } from 'arc-frontend/react';
import { motion } from 'framer-motion';
import { apiRequest } from '../lib/api/client';
import { useMotionTransition } from '../lib/motion/useMotionTransition';
import type { Project } from '../types/project';
import { UpgradeCaseMapping, type UpgradeCase } from './TaskQaSection';

type Preview = {
  revision: string;
  eligible: { id: string; title: string; cases: UpgradeCase[] }[];
  excluded: { id: string; reason: string }[];
};

const reasons: Record<string, string> = {
  protected: 'Protected work', 'unresolved-scope': 'Scope not confirmed', 'unapproved-project': 'Project inactive or unapproved',
  'incomplete-family': 'Incomplete task details', subtask: 'Reviewed with parent', generated: 'Generated work',
  'mixed-family': 'Family spans projects', 'unknown-owner': 'Owner unknown', 'not-relevant': 'Relevance not confirmed',
  archived: 'Archived', status: 'Outside To Do or Dev Test', bug: 'Open bug', activity: 'Activity or uncertain availability',
  'no-checklist': 'No checklist cases',
};

type Receipt = {
  cards: { id: string; enrollmentId?: string; state: 'preview' | 'attached' | 'removed' }[];
  conflicts: string[];
  excluded: Preview['excluded'];
};

export function UpgradePreview({ project, path, rehearsalEpoch }: { project: Project; path: string; rehearsalEpoch?: number }) {
  const rehearsal = rehearsalEpoch !== undefined;
  const [review, setReview] = useState<string>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [uncertain, setUncertain] = useState(false);
  const [state, setState] = useState<'closed' | 'loading' | 'ready' | 'saving' | 'saved' | 'failed' | 'stale'>('closed');
  const [preview, setPreview] = useState<Preview>();
  const [selected, setSelected] = useState<string[]>([]);
  const [group, setGroup] = useState('eligible');
  const request = useRef(0);
  const status = useRef<HTMLDivElement>(null);
  const { fast } = useMotionTransition();
  const saving = state === 'saving';
  const busy = saving || state === 'loading';

  async function load() {
    const current = ++request.current;
    setPreview(undefined);
    setReview(undefined);
    setReceipt(undefined);
    setUncertain(false);
    setSelected([]);
    setGroup('eligible');
    setState('loading');
    try {
      const result = await apiRequest<Preview>(path + '/preview', { method: 'POST', body: {}, signal: AbortSignal.timeout(15000) });
      if (request.current !== current) return;
      setPreview(result);
      setState('ready');
    } catch {
      if (request.current === current) setState('failed');
    }
  }

  async function enrollment(previewId: string, confirm = false, undo?: string) {
    setState('saving');
    try {
      const result = await apiRequest<Receipt>(path + '/enrollment', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        body: { previewId, expectedEpoch: rehearsalEpoch, ...(confirm && { confirm, ...(undo && { undo }) }) },
      });
      setReceipt(result);
      setUncertain(false);
    } catch {
      setUncertain(true);
    } finally {
      setState('saved');
      status.current?.focus();
    }
  }

  async function save() {
    if (!preview || !selected.length || state !== 'ready') return;
    setState('saving');
    try {
      const result = await apiRequest<{ reviewId: string }>(path + '/preview', { method: 'POST', body: { revision: preview.revision, selected },
        signal: AbortSignal.timeout(15000) });
      if (rehearsal) {
        setReview(result.reviewId);
        await enrollment(result.reviewId);
        return;
      }
      setState('saved');
    } catch (error) {
      setPreview(undefined);
      setSelected([]);
      setState((error as { status?: number })?.status === 409 ? 'stale' : 'failed');
    }
  }

  const close = () => {
    if (saving) return;
    ++request.current;
    setState('closed');
  };
  const counts = preview && { eligible: preview.eligible.length, excluded: preview.excluded.length, selected: selected.length };
  const reviewing = rehearsal && review;
  const pending = receipt?.cards.every(c => c.state === 'preview');
  const title = (id: string) => preview?.eligible.find(c => c.id === id)?.title ?? id;
  return <>
    <Button size="sm" onClick={load}>Preview upgrades</Button>
    <Dialog open={state !== 'closed'} onClose={close} title="Preview upgrades" eyebrow={project.name + (rehearsal ? ' · Classic' : '')}
      accentColor={project.color} description={rehearsal ? 'Rehearsal only. Plans leave checklists and mode unchanged.' :
        'Select work you still need. Saving keeps each checklist unchanged.'}
      footer={<>
        <Button disabled={saving} onClick={close}>{state === 'saved' && !pending ? 'Done' : 'Cancel'}</Button>
        {reviewing && !uncertain && pending && !receipt?.conflicts.length &&
          <Button variant="primary" disabled={saving} onClick={() => enrollment(review, true)}>Confirm selection</Button>}
        {preview && !reviewing && state !== 'saved' && <Button variant="primary" disabled={!selected.length || busy} onClick={save}>
          {saving ? 'Saving…' : rehearsal ? 'Preview changes' : 'Save selection'}
        </Button>}
      </>}>
      <div role="status" tabIndex={-1} ref={status}>{state === 'loading' ? 'Loading preview…' : reviewing ? saving ? 'Checking selection…' :
        receipt && !pending ? receipt.cards.filter(c => c.state === 'attached').length + ' attached' : 'Review selection' : state === 'saved' ? 'Selection saved' :
        counts && counts.selected + ' selected'}</div>
      {(state === 'failed' || state === 'stale') && <>
        <Notice tone="danger" title={state === 'stale' ? 'Work changed. Review again.' : 'Preview unavailable. Try again.'} />
        <Button onClick={load}>Refresh preview</Button>
      </>}
      {reviewing && <motion.div key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}
        className="task-details-section" aria-busy={busy} style={{ overflowWrap: 'anywhere' }}>
        {uncertain ? <>
          <Notice tone="danger" title="Selection unverified. Check again before continuing." />
          <Button disabled={saving} onClick={() => enrollment(review)}>Check selection</Button>
        </> : receipt && <>
          <strong>Selected · {receipt.cards.length}</strong>
          {receipt.cards.map(card => <p key={card.id}>
            {title(card.id)} {card.state === 'removed' ? '· Plan removed' : card.state === 'attached' &&
              <Button size="sm" aria-label={'Undo ' + title(card.id)} disabled={saving || !card.enrollmentId}
                onClick={() => enrollment(review, true, card.enrollmentId)}>Undo</Button>}
          </p>)}
          <strong>Skipped · {receipt.excluded.filter(row => !selected.includes(row.id)).length + (counts?.eligible ?? 0) - selected.length}</strong>
          {receipt.excluded.filter(row => !selected.includes(row.id)).map(row => <p key={row.id}>{reasons[row.reason] ?? 'Needs review'}</p>)}
          <strong>Conflicts · {receipt.conflicts.length}</strong>
          {receipt.conflicts.map(id => <p key={id}>{title(id)}</p>)}
          {!!receipt.conflicts.length && <Button disabled={saving} onClick={load}>Refresh preview</Button>}
        </>}
      </motion.div>}
      {!reviewing && preview && counts && <div aria-busy={busy}>
        <div className="task-qa-actions">
          <Segmented label="Review group" value={group} onSelect={setGroup} options={[
            { value: 'eligible', label: 'Eligible · ' + counts.eligible },
            { value: 'excluded', label: 'Excluded · ' + counts.excluded },
          ]} />
          <a download="preview-counts.json" href={'data:application/json,' + encodeURIComponent(JSON.stringify(counts))}>
            Export counts
          </a>
        </div>
        <motion.div key={group} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}
          style={{ overflowWrap: 'anywhere' }}>
          {group === 'eligible' ? preview.eligible.map(row => <section key={row.id} className="task-details-section">
            <Checkbox label={row.title} checked={selected.includes(row.id)} disabled={state !== 'ready'}
              onChange={() => setSelected(ids => ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids, row.id])} />
            <UpgradeCaseMapping cases={row.cases} />
          </section>) : preview.excluded.map(row => <p key={row.id}>{row.id} · {reasons[row.reason] ?? 'Needs review'}</p>)}
          {group === 'eligible' && !counts.eligible && <p>No eligible tasks. Check exclusions.</p>}
          {group === 'excluded' && !counts.excluded && <p>No exclusions.</p>}
        </motion.div>
      </div>}
    </Dialog>
  </>;
}
