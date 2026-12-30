import { verificationEnabled } from '../../lib/verification';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from 'arc-frontend/react';
import { contents, readChapter, type Chapter } from '../../lib/api/documentation';
import { fetchProductBodies, fetchProductMaps } from '../../lib/api/product';
import { fetchMe } from '../../lib/api/users';
import { apiRequest } from '../../lib/api/client';
import { getStoredUser } from '../../lib/auth/tokenStorage';
import type { ProductBody, ProductIndexItem } from '../../types/product';
import { ProductIdeas } from './ProductIdeas';
import { childrenOf } from './ProductMap';

type Props = {
  org: string; project: string; map: string; user: string; revision: number;
  records: ProductIndexItem[];
};
type Edition = Awaited<ReturnType<typeof contents>>;
type Change = { key: string; item: ProductIndexItem; text: string };
const approved = (chapter: Chapter) => chapter.status === 'approved' && !chapter.gaps.length;

async function tourEpoch(project: string) {
  const policy = await apiRequest<{ available: boolean; stopped: boolean; mode: string; epoch: number }>(
    '/projects/' + project + '/qa-runs/verification', { cache: 'no-store' });
  if (policy.available === true && policy.stopped === false && ['assisted', 'automated'].includes(policy.mode)
    && Number.isSafeInteger(policy.epoch)) return policy.epoch;
}

async function authorize({ org, project, map, user, revision }: Props) {
  const current = await tourEpoch(project);
  if (current == null || getStoredUser()?.id !== user || (await fetchMe()).id !== user)
    throw new Error('Unavailable');
  if (!(await fetchProductMaps(org, project)).some(m => m.id === map && m.revision === revision))
    throw new Error('Map changed');
  return current;
}

async function releases(props: Props) {
  const { records, org, project, map } = props;
  const references = records.filter(row => row.kind === 'okf');
  const bodies: Record<string, ProductBody> = {};
  for (let i = 0; i < references.length; i += 50) {
    Object.assign(bodies, await fetchProductBodies(org, project, map, references.slice(i, i + 50).map(r => r.id)));
  }
  const groups = new Map<ProductIndexItem, Change[]>();
  for (const item of references) {
    const body = bodies[item.id];
    if (body?.evidence !== 'verified' || !/^release:\S+/.test(body.ref ?? '') || !body.source_revision || !body.text) continue;
    for (const feature of records.filter(row => row.kind === 'feature' &&
      (row.links.some(link => link.to === item.id) || item.links.some(link => link.to === row.id)))) {
      const key = JSON.stringify([feature.id, item.id, item.hash]);
      groups.set(feature, [...groups.get(feature) ?? [], { item, key, text: body.text }]);
    }
  }
  return groups;
}

export function ProductTour(props: Props) {
  return verificationEnabled() ? <EnabledTour {...props} /> : null;
}

function EnabledTour(props: Props) {
  const { org, project, map, user, revision, records } = props;
  const [params, setParams] = useSearchParams();
  const token = params.get('tour');
  const base = '/organizations/' + org + '/projects/' + project;
  const [view, setView] = useState<'changes' | 'understand'>();
  const [inbox, setInbox] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [edition, setEdition] = useState<Edition>();
  const [groups, setGroups] = useState<Map<ProductIndexItem, Change[]>>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Chapter>();
  const [epoch, setEpoch] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  const history = 'arc:tour:' + JSON.stringify([user, org, project, map]);
  const target = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const unavailable = 'This tour is unavailable or has changed. Refresh the map and check your access.';

  function launch(chapter?: Chapter) {
    setSelected(chapter);
    const next = new URLSearchParams(params);
    if (chapter) next.set('tour', crypto.randomUUID());
    else next.delete('tour');
    setParams(next, { replace: true });
  }

  useEffect(() => {
    let active = true;
    void tourEpoch(project).then(current => { if (active) setEnabled(current != null); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; ++request.current; };
  }, [project]);

  async function open(next: 'changes' | 'understand') {
    const id = ++request.current;
    if (token) launch();
    setView(next);
    setBusy(true);
    setError('');
    setEdition(undefined);
    setGroups(undefined);
    try {
      const current = await authorize(props);
      if (id !== request.current) return;
      if (next === 'changes') {
        const changes = await releases(props);
        if (id !== request.current) return;
        setGroups(changes);
        setSeen([...changes.values()].flat().filter(c => localStorage.getItem(history + c.key) === '1').map(c => c.key));
      } else {
        const result = await contents(project, map);
        if (id !== request.current) return;
        setEdition(result);
        setEpoch(current);
      }
    } catch {
      if (id === request.current) setError(unavailable);
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  useEffect(() => {
    const node = target.current;
    if (!node || !selected || !token || !edition) return;
    let active = true;
    let known = new Set<string>();
    let listed: Awaited<ReturnType<typeof releases>> | undefined;
    async function read() {
      if (await authorize(props) !== epoch) throw new Error('Access changed');
      const latest = await contents(project, map);
      if (latest.revision !== edition!.revision) throw new Error('Manual changed');
      const chapter = await readChapter(project, map, latest.revision, selected!.id);
      if (!approved(chapter) || chapter.id !== selected!.id || !chapter.body.steps.length ||
        !chapter.body.verifiedAt) throw new Error('No approved steps');
      const features = records.filter(row => row.kind === 'feature' && chapter.body.sources.includes('product:' + row.id));
      // Never attribute a multi-feature journey's answers to an arbitrary capability.
      const feature = features.length === 1 ? features[0] : undefined;
      const body = feature && (await fetchProductBodies(org, project, map, [feature.id]))[feature.id];
      const verified = body?.evidence === 'verified' ? body : undefined;
      if (feature && !listed) listed = await releases(props);
      const changes = feature ? listed?.get(feature) ?? [] : [];
      if (getStoredUser()?.id !== user) throw new Error('Reader changed');
      known = new Set(changes.map(change => change.key));
      return {
        version: JSON.stringify([user, org, project, map, revision, epoch, latest.revision, chapter.id]),
        role: chapter.audience, title: chapter.title, purpose: verified?.why || chapter.body.text,
        steps: chapter.body.steps.map(({ action, result, image }) => ({ action, result, image })),
        feature: feature?.id, limits: verified?.limitations, cases: verified?.cases,
        changes: changes.filter(({ key }) => !localStorage.getItem(history + key)).map(({ key, text }) => ({ key, text })),
      };
    }
    async function respond(event: Event) {
      const nonce = (event as CustomEvent).detail;
      if (typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce)) return;
      try {
        const data = await read();
        if (active) node!.dispatchEvent(new CustomEvent(nonce, { detail: JSON.stringify(data) }));
      } catch {
        if (!active) return;
        setError(unavailable);
        node!.dispatchEvent(new CustomEvent(nonce, { detail: '' }));
      }
    }
    function viewed(event: Event) {
      const key = (event as CustomEvent).detail;
      if (!known.has(key)) return;
      try { localStorage.setItem(history + key, '1'); }
      catch { setError('Could not save your place. Allow local storage and try again.'); }
    }
    node.addEventListener('arc-tour-read', respond);
    node.addEventListener('arc-tour-viewed', viewed);
    return () => {
      active = false;
      node.removeEventListener('arc-tour-read', respond);
      node.removeEventListener('arc-tour-viewed', viewed);
    };
  }, [selected, token, edition, epoch, records, project, org, map, history, user, revision]);

  if (!enabled) return null;
  const journeys = edition?.chapters.filter(chapter => approved(chapter) &&
    (chapter.topic === 'journeys' || chapter.topic === 'getting-started' || chapter.topic?.startsWith('journey-'))) ?? [];
  const pending = [...groups ?? []].map(([feature, rows]) =>
    ({ feature, rows: rows.filter(row => !seen.includes(row.key)) })).filter(group => group.rows.length);
  return <section aria-label="Product tours">
    <div className="product-toolbar">
      <Button size="sm" aria-pressed={view === 'changes'} onClick={() => void open('changes')}>What’s new</Button>
      <Button size="sm" aria-pressed={view === 'understand'} onClick={() => void open('understand')}>Understand my product</Button>
      <Button size="sm" aria-expanded={inbox} onClick={() => setInbox(!inbox)}>My ideas</Button>
      {view && <Button variant="link" onClick={() => { ++request.current; setView(undefined); launch(); }}>Close tour</Button>}
    </div>
    {inbox && <ProductIdeas org={org} project={project} map={map} user={user} />}
    {view && <div key={view} className="product-view" aria-live="polite">
      {busy && <p role="status">Checking tour sources…</p>}
      {error ? <p role="alert">{error}</p> : null}
      {groups && !pending.length && <p>No unseen verified changes. Explore the map for details.</p>}
      {pending.map(({ feature, rows }) => <section key={feature.id}>
        <h2><Link className="text-link" to={'?id=' + encodeURIComponent(feature.id)}>{feature.title}</Link></h2>
        {rows.map(({ item, key, text }) => <div key={key} className="product-toolbar">
          <Link className="text-link" to={'?id=' + encodeURIComponent(item.id)}>{item.title}</Link>
          <span>{text}</span>
          <Button size="sm" onClick={() => {
            try { localStorage.setItem(history + key, '1'); setSeen([...seen, key]); }
            catch { setError('Allow local storage to save viewed changes.'); }
          }}>Mark viewed</Button>
        </div>)}
      </section>)}
      {edition && <>
        <p className="product-summary">{childrenOf(records, null)[0]?.summary || 'Choose a journey to see how the product works.'}</p>
        {!journeys.length && <p>No approved journeys yet. Check the review status in the manual.</p>}
        {journeys.map(chapter => <div className="product-toolbar" key={chapter.id}>
          <strong>{chapter.title}</strong><span>{chapter.audience} · {chapter.locale}</span>
          <Button size="sm" aria-label={'Show me ' + chapter.title + ' as ' + chapter.audience}
            aria-pressed={selected?.id === chapter.id && !!token}
            onClick={() => launch(chapter)}>Show me</Button>
        </div>)}
        {selected && token && <div ref={target} data-arc-tour={token} data-reader={user}>
          <p role="status">Open the Arc Todo side panel to try {selected.title} as {selected.audience}. Choose another role to switch.</p>
        </div>}
        <div className="product-toolbar">
          <Link className="text-link" to={base + '/documentation/' + map}>Open manual</Link>
          <Link className="text-link" to={base + '/videos'}>Browse project videos</Link>
        </div>
      </>}
    </div>}
  </section>;
}
