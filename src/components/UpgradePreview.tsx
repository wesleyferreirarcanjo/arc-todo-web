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

export function UpgradePreview({ project, path }: { project: Project; path: string }) {
  const [state, setState] = useState<'closed' | 'loading' | 'ready' | 'saving' | 'saved' | 'failed' | 'stale'>('closed');
  const [preview, setPreview] = useState<Preview>();
  const [selected, setSelected] = useState<string[]>([]);
  const [group, setGroup] = useState('eligible');
  const request = useRef(0);
  const { fast } = useMotionTransition();
  const saving = state === 'saving';
  const busy = saving || state === 'loading';

  async function load() {
    const current = ++request.current;
    setPreview(undefined);
    setSelected([]);
    setGroup('eligible');
    setState('loading');
    try {
      const result = await apiRequest<Preview>(path, { method: 'POST', body: {}, signal: AbortSignal.timeout(15000) });
      if (request.current !== current) return;
      setPreview(result);
      setState('ready');
    } catch {
      if (request.current === current) setState('failed');
    }
  }

  async function save() {
    if (!preview || !selected.length || state !== 'ready') return;
    setState('saving');
    try {
      await apiRequest(path, { method: 'POST', body: { revision: preview.revision, selected },
        signal: AbortSignal.timeout(15000) });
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
  return <>
    <Button size="sm" onClick={load}>Preview upgrades</Button>
    <Dialog open={state !== 'closed'} onClose={close} title="Preview upgrades" eyebrow={project.name}
      accentColor={project.color} description="Select work you still need. Saving keeps each checklist unchanged."
      footer={<>
        <Button disabled={saving} onClick={close}>{state === 'saved' ? 'Done' : 'Cancel'}</Button>
        {preview && state !== 'saved' && <Button variant="primary" disabled={!selected.length || busy} onClick={save}>
          {saving ? 'Saving…' : 'Save selection'}
        </Button>}
      </>}>
      <div role="status">{state === 'loading' ? 'Loading preview…' : state === 'saved' ? 'Selection saved' :
        counts && counts.selected + ' selected'}</div>
      {(state === 'failed' || state === 'stale') && <>
        <Notice tone="danger" title={state === 'stale' ? 'Work changed. Review again.' : 'Preview unavailable. Try again.'} />
        <Button onClick={load}>Refresh preview</Button>
      </>}
      {preview && counts && <div aria-busy={busy}>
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
