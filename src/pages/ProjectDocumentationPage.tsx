import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, Dialog, EmptyState, Field, Notice, Select } from 'arc-frontend/react';
import { WorkspaceEyebrow } from '../components/WorkspaceChrome';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDocumentChrome } from '../hooks/useDocumentChrome';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { contents, exportPdf, readChapter, updateChapter, type Prose } from '../lib/api/documentation';
import { fetchProductMaps } from '../lib/api/product';
import { getProjectColor } from '../lib/color/entityColor';
import { ApiError } from '../lib/api/client';
import '../styles/documentation.css';

const labels: Record<string, string> = {
  all: 'All audiences', user: 'End users', owner: 'Business owners', developer: 'Developers',
  en: 'English', 'pt-BR': 'Português (Brasil)', 'needs-review': 'Needs review',
  approved: 'Approved', draft: 'Draft', rejected: 'Rejected',
};
const options = (values: string[]) => [...new Set(values)].map(value => ({ value, label: labels[value] ?? value }));

export function ProjectDocumentationPage() {
  const { orgId, projectId, mapId } = useParams();
  useDocumentChrome('Documentation');
  return <Manual key={[orgId, projectId, mapId].join('/')} org={orgId!} project={projectId!} map={mapId} />;
}

function Manual({ org, project, map }: { org: string; project: string; map?: string }) {
  const { currentProject } = useWorkspace();
  const accent = currentProject && getProjectColor(currentProject);
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [panel, setPanel] = useState<'Contents' | 'Review' | null>(null);
  const [edition, setEdition] = useState<Awaited<ReturnType<typeof contents>>>();
  const [product, setProduct] = useState(map);
  const [locale, setLocale] = useState('');
  const [audience, setAudience] = useState('all');
  const [selected, setSelected] = useState('');
  const [chapter, setChapter] = useState<Awaited<ReturnType<typeof readChapter>>>();
  const [draft, setDraft] = useState<Prose>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const chapters = edition?.chapters ?? [];
  const localized = chapters.filter(c => c.locale === locale);
  const audiences = [...new Set(localized.map(c => c.audience))];
  const filtered = localized.filter(c => audience === 'all' || c.audience === audience);
  const id = filtered.find(c => c.id === selected)?.id ?? filtered[0]?.id;
  const locked = busy || !!draft;

  useEffect(() => {
    let active = true;
    async function load() {
      const key = map ?? (await fetchProductMaps(org, project))[0]?.id;
      const index = key ? await contents(project, key) : { chapters: [], revision: 0 };
      if (!active) return;
      setProduct(key);
      setEdition(index);
      setLocale(old => index.chapters.some(c => c.locale === old) ? old : index.chapters[0]?.locale ?? '');
    }
    load().catch(() => { if (active) setError('Could not load this manual. Check project access and retry.'); });
    return () => { active = false; };
  }, [org, project, map, reload]);

  useEffect(() => {
    let active = true;
    setChapter(undefined);
    if (product && id && edition) {
      readChapter(project, product, edition.revision, id).then(data => {
        if (active) setChapter(data);
      }).catch(() => { if (active) setError('Could not load this chapter. Check its images and retry.'); });
    }
    return () => { active = false; };
  }, [project, product, edition, id]);

  function refresh() {
    setError('');
    setReload(value => value + 1);
  }

  async function action(change: Prose | 'approve' | 'reject' | 'export') {
    if (!edition || !product || !id || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (change === 'export') {
        await exportPdf(project, product, edition.revision, locale, audience === 'all' ? audiences : [audience]);
        setMessage('PDF downloaded');
      } else {
        await updateChapter(project, product, edition.revision, id, change);
        setMessage(change === 'approve' ? 'Chapter approved' : change === 'reject' ? 'Chapter rejected' : 'Draft saved');
        setDraft(undefined);
        setPanel(null);
        setChapter(undefined);
        refresh();
      }
    } catch (err) {
      setPanel(null);
      setError(err instanceof ApiError && err.status === 409
        ? 'The manual or its sources changed. Copy any edits before reloading.'
        : change === 'export' ? 'PDF unavailable. Check the images and chapter approvals before retrying.'
          : 'Changes could not be saved. Check the chapter and retry.');
    } finally {
      setBusy(false);
    }
  }

  const nav = <nav aria-label="Chapters" className="manual-stack">
    {filtered.map(c => <Button key={c.id} variant="link" disabled={locked} aria-current={id === c.id ? 'page' : undefined}
      onClick={() => { setSelected(c.id); setPanel(null); setError(''); setMessage(''); }}>
      {c.title} · {labels[c.audience]}
    </Button>)}
  </nav>;
  const body = chapter?.body;
  const review = chapter && <div className="manual-stack">
    <p role="status">{labels[chapter.status]} · Revision {edition?.revision}</p>
    {chapter.gaps.length > 0 && <>
      <Notice tone="danger" title="Missing or changed proof" />
      <p>{chapter.gaps.join(', ')}</p>
    </>}
    {chapter.original && <>
      <h3>Previous version</h3>
      <p className="product-reference-text" lang={locale}>{chapter.original.title}{'\n'}{chapter.original.text}{'\n'}{chapter.original.example}</p>
    </>}
    <div className="page-links">
      <Button disabled={locked || chapter.gaps.length > 0 || chapter.status === 'approved'} onClick={() => action('approve')}>Approve</Button>
      <Button disabled={locked || chapter.status === 'rejected'} onClick={() => action('reject')}>Reject</Button>
    </div>
  </div>;

  return <div className="page-shell product-page">
    <header className="page-header">
      <WorkspaceEyebrow />
      <h1>Documentation</h1>
      <div className="page-links">
        <Link to="/documentation" className="text-link">All manuals</Link>
        {product && <Link to={`/organizations/${org}/projects/${project}/product/${product}`} className="text-link">{product}</Link>}
      </div>
    </header>
    {error && <Notice tone="danger" title={error} actions={<Button disabled={locked} onClick={refresh}>Reload</Button>} />}
    {message && <p className="status-message" role="status">{message}</p>}
    {!edition && !error && <p role="status">Loading manual…</p>}
    {edition && !chapters.length && <EmptyState icon="document" title="No chapters yet"
      body="Ask your connected agent to draft this manual from the Product map." />}
    {!!chapters.length && <>
      <div className="product-toolbar">
        <Select label="Language" value={locale} options={options(chapters.map(c => c.locale))} disabled={locked}
          onSelect={value => { setLocale(value); setAudience('all'); }} />
        <Select label="Audience" value={audience} options={options(['all', ...audiences])} disabled={locked} onSelect={setAudience} />
        <Button variant="primary" disabled={locked || !chapter || filtered.some(c => c.status !== 'approved')}
          onClick={() => action('export')}>Export PDF</Button>
        {mobile && <>
          <Button onClick={() => setPanel('Contents')}>Contents</Button>
          <Button disabled={!chapter} onClick={() => setPanel('Review')}>Review</Button>
        </>}
      </div>
      <div className="manual-layout">
        {!mobile && <aside><h2>Contents</h2>{nav}</aside>}
        {body && chapter ? <article className="manual-stack product-view" key={chapter.id} lang={locale}>
          <h2>{body.title}</h2>
          {draft ? <form className="manual-stack" onSubmit={e => { e.preventDefault(); void action(draft); }}>
            <Field label="Title" value={draft.title} maxLength={160} required autoFocus disabled={busy}
              onChange={e => setDraft({ ...draft, title:e.target.value })} />
            <Field as="textarea" label="Chapter" rows={12} value={draft.text} required maxLength={50000} disabled={busy}
              onChange={e => setDraft({ ...draft, text:e.target.value })} />
            <Field as="textarea" label="Example" rows={4} value={draft.example} required maxLength={3000} disabled={busy}
              onChange={e => setDraft({ ...draft, example:e.target.value })} />
            <div className="page-links">
              <Button type="submit" disabled={busy}>Save draft</Button>
              <Button type="button" disabled={busy} onClick={() => setDraft(undefined)}>Cancel</Button>
            </div>
          </form> : <>
            <p className="product-reference-text">{body.text}</p>
            <h3>Example</h3>
            <p className="product-reference-text">{body.example}</p>
            <Button disabled={busy} onClick={() => setDraft({ title:body.title,text:body.text,example:body.example })}>Edit chapter</Button>
          </>}
          {body.figures.map(f => <figure key={f.ref}>
            {f.image ? <img src={f.image} alt={f.caption} /> : <Notice tone="danger" title="Image unavailable" />}
            <figcaption>{f.caption}{f.version && ' · ' + f.version + ' · ' + f.labels?.join(' → ')}</figcaption>
          </figure>)}
          {body.steps.map((step,i) => <figure key={i}>
            {step.image ? <div className="manual-step">
              <img src={step.image} alt={step.action} />
              {step.x != null && step.y != null && <i style={{left:step.x+'%',top:step.y+'%'}} />}
            </div> : <Notice tone="danger" title="Step image unavailable" />}
            <figcaption>{i + 1}. {step.action} → {step.result}</figcaption>
          </figure>)}
          <h3>Sources</h3>
          <p className="product-meta">{body.sources.join(' · ')} · {body.verifiedAt}</p>
        </article> : <div role="status">{!error && 'Loading chapter…'}</div>}
        {!mobile && <aside><h2>Changes and approval</h2>{review}</aside>}
      </div>
      <Dialog title={panel ?? 'Review'} open={mobile && !!panel} accentColor={accent ?? undefined} onClose={() => setPanel(null)}>
        {panel === 'Contents' ? nav : review}
      </Dialog>
    </>}
  </div>;
}
