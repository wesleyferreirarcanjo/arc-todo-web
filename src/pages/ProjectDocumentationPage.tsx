import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Badge, Button, Dialog, EmptyState, Field, GroupLabel, Notice, Pressable, Segmented, Select, Tabs, Toast } from 'arc-frontend/react';
import { entityAccentStyle, WorkspaceEyebrow } from '../components/WorkspaceChrome';
import { MarkdownContent } from '../components/MarkdownContent';
import { ManualCompareDialog } from '../components/documentation/ManualCompareDialog';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDocumentChrome } from '../hooks/useDocumentChrome';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { contents, exportPdf, readChapter, updateChapter, type Chapter, type Prose } from '../lib/api/documentation';
import { fetchProductMaps } from '../lib/api/product';
import { getProjectColor } from '../lib/color/entityColor';
import { ApiError } from '../lib/api/client';
import { chapterSections, describeGap, exportReadiness, formatSourceItem, groupChaptersByAudience } from '../lib/documentation/manualView';
import '../styles/documentation.css';

const labels: Record<string, string> = {
  all: 'All', user: 'End users', owner: 'Business owners', developer: 'Developers',
  en: 'English', 'pt-BR': 'Português (Brasil)', 'needs-review': 'Needs review',
  approved: 'Approved', draft: 'Draft', rejected: 'Rejected',
};
const needsReview = (c: Chapter) => c.status !== 'approved';
type Detail = Awaited<ReturnType<typeof readChapter>>;

export function ProjectDocumentationPage() {
  const { orgId, projectId, mapId } = useParams();
  useDocumentChrome('Documentation');
  return <Manual key={[orgId, projectId, mapId].join('/')} org={orgId!} project={projectId!} map={mapId} />;
}

function Manual({ org, project, map }: { org: string; project: string; map?: string }) {
  const { currentProject } = useWorkspace();
  const accent = currentProject ? getProjectColor(currentProject) : undefined;
  const mobile = useMediaQuery(SHELL_MOBILE_QUERY);
  const [params, setParams] = useSearchParams();
  const reviewOnly = params.get('filter') === 'needs-review';
  const [panel, setPanel] = useState<'Chapters' | 'Compare' | null>(null);
  const [edition, setEdition] = useState<Awaited<ReturnType<typeof contents>>>();
  const [product, setProduct] = useState(map);
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('');
  const [audience, setAudience] = useState('all');
  const selected = params.get('chapter');
  const [expanded, setExpanded] = useState<string>();
  const [detail, setDetail] = useState<Detail>();
  const [draft, setDraft] = useState<Prose>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const reader = useRef<HTMLElement>(null);
  const projectPath = '/organizations/' + org + '/projects/' + project;
  const productPath = projectPath + '/product/' + encodeURIComponent(product ?? '');

  const chapters = edition?.chapters ?? [];
  const locale = language || chapters.find(c => c.id === selected)?.locale || (reviewOnly && chapters.find(needsReview)?.locale) || chapters[0]?.locale || '';
  const localized = chapters.filter(c => c.locale === locale);
  const groups = groupChaptersByAudience(localized);
  const ordered = groups.flatMap(group => group.chapters);
  const scoped = ordered.filter(c => audience === 'all' || c.audience === audience);
  const pending = scoped.filter(needsReview);
  const visible = reviewOnly ? pending : scoped;
  const id = draft ? detail?.id : (visible.find(c => c.id === selected) ?? visible[0])?.id;
  const chapter = detail?.id === id ? detail : undefined;
  const number = ordered.findIndex(c => c.id === id) + 1;
  const position = visible.findIndex(c => c.id === id);
  const openGroup = expanded ?? visible[position]?.audience;
  const locked = busy || !!draft;
  const pdf = exportReadiness(chapters, locale, audience);
  const canApprove = chapter && chapter.status !== 'approved' && !chapter.gaps.length;
  const languages = [...new Set(chapters.map(c => c.locale))].map(value => ({ value, label: labels[value] ?? value }));
  const tabs = [{ audience: 'all', chapters: ordered }, ...groups].map(group => ({
    id: group.audience, label: labels[group.audience] + ' (' + group.chapters.length + ')', disabled: locked,
  }));

  useEffect(() => {
    let active = true;
    async function load() {
      const maps = await fetchProductMaps(org, project).catch(err => {
        if (!map) throw err;
        console.warn('Could not load manual name. Using the Product map ID.', err);
        return [];
      });
      const key = map ?? maps[0]?.id;
      const index = key ? await contents(project, key) : { chapters: [], revision: 0 };
      if (!active) return;
      setProduct(key);
      setName(maps.find(item => item.id === key)?.name || key || '');
      setEdition(index);
    }
    load().catch(() => { if (active) setError('Could not load this manual. Check project access and retry.'); });
    return () => { active = false; };
  }, [org, project, map, reload]);

  useEffect(() => {
    let active = true;
    setDetail(undefined);
    if (product && id && edition) {
      readChapter(project, product, edition.revision, id).then(data => {
        if (active) setDetail(data);
      }).catch(() => { if (active) setError('Could not load this chapter. Check its images and retry.'); });
    }
    return () => { active = false; };
  }, [project, product, edition, id]);

  function refresh() {
    setError('');
    setReload(value => value + 1);
  }

  function showChapters(scope: string, lang: string, review = reviewOnly, chapterId?: string) {
    const next = new URLSearchParams(params);
    if (review) next.set('filter', 'needs-review');
    else next.delete('filter');
    if (chapterId) next.set('chapter', chapterId);
    else next.delete('chapter');
    setLanguage(lang);
    setAudience(scope);
    setExpanded(undefined);
    setError('');
    setParams(next, { replace: true });
  }

  function filter(review: boolean) {
    showChapters(audience, locale, review);
  }

  function selectChapter(next: string) {
    showChapters(audience, locale, reviewOnly, next);
    setPanel(null);
    setMessage('');
    reader.current?.focus({ preventScroll: true });
    reader.current?.scrollIntoView?.({ block: 'start' });
  }

  async function action(change: Prose | 'approve' | 'reject' | 'export') {
    if (!edition || !product || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (change === 'export') {
        await exportPdf(project, product, edition.revision, locale, pdf.targetAudiences);
        setMessage('PDF downloaded');
      } else if (id) {
        await updateChapter(project, product, edition.revision, id, change);
        setMessage(change === 'approve' ? 'Chapter approved' : change === 'reject' ? 'Chapter rejected' : 'Draft saved');
        setDraft(undefined);
        setDetail(undefined);
        setLanguage(locale);
        refresh();
      }
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409
        ? 'The manual or its sources changed. Copy any edits before reloading.'
        : change === 'export' ? 'PDF unavailable. Check the images and chapter approvals before retrying.'
          : 'Changes could not be saved. Check the chapter and retry.');
    } finally {
      setBusy(false);
    }
  }

  const languagePicker = <Select label="Language" hideLabel={!mobile} value={locale} options={languages} disabled={locked}
    onSelect={value => showChapters('all', value)} />;
  const nav = <nav aria-label="Chapters" className="manual-rail">
    {mobile && <>
      {languagePicker}
      <Select label="Audience" value={audience} options={tabs.map(t => ({ value: t.id, label: t.label }))}
        onSelect={value => showChapters(value, locale)} />
    </>}
    <Segmented label="Chapter filter" value={reviewOnly ? 'review' : 'all'} disabled={locked}
      options={[{ value: 'all', label: 'All (' + scoped.length + ')' },
        { value: 'review', label: 'Needs review (' + pending.length + ')' }]}
      onSelect={value => filter(value === 'review')} />
    {groupChaptersByAudience(visible).map(group => <div key={group.audience} className="manual-group">
      <GroupLabel text={labels[group.audience]} meta={String(group.chapters.length)} open={openGroup === group.audience}
        onToggle={open => setExpanded(open ? group.audience : '')} />
      {openGroup === group.audience && group.chapters.map(c => <Pressable key={c.id} disabled={locked} className="manual-chapter-row"
        aria-current={id === c.id ? 'page' : undefined} data-status={c.status} onClick={() => selectChapter(c.id)}>
        <span>{String(ordered.indexOf(c) + 1).padStart(2, '0')}</span>
        <span>{c.title}</span>
        <span role="img" aria-label={labels[c.status]} title={labels[c.status]}>{needsReview(c) ? '!' : '●'}</span>
      </Pressable>)}
    </div>)}
    {reviewOnly && !pending.length && <p>No chapters need review.</p>}
    <div className="manual-legend">
      <span>● Approved ({scoped.length - pending.length})</span>
      <span>! Needs review ({pending.length})</span>
    </div>
  </nav>;

  const body = chapter?.body;
  const close = () => setPanel(null);
  const reviewCount = ordered.filter(needsReview).length;
  const reviewLink = reviewCount > 0 && <Pressable disabled={locked} onClick={() => showChapters('all', locale, true)}>
    <Badge tone="warning">{reviewCount} {reviewCount === 1 ? 'needs' : 'need'} review →</Badge>
  </Pressable>;
  const scopeHint = <p className="manual-scope" id="manual-export-hint">
    {pdf.canExport
      ? mobile ? 'PDF · ' + pdf.approvedCount + ' approved · ' + pdf.omittedCount + ' omitted'
        : 'PDF exports ' + pdf.approvedCount + ' approved ' + (pdf.approvedCount === 1 ? 'chapter' : 'chapters') + ' · ' + pdf.omittedCount + ' omitted until reviewed'
      : 'Approve at least one chapter for ' + pdf.blockingAudiences.map(key => labels[key]).join(', ') + ' to export a PDF.'}
  </p>;

  return <div className="page-shell manual-page" style={entityAccentStyle(accent)}>
    <header className="manual-header">
      <div className="manual-breadcrumbs">
        <div className="manual-actions">
          <WorkspaceEyebrow />
          {currentProject && <span className="workspace-eyebrow">/ {currentProject.name}</span>}
        </div>
        {!mobile && <Link to="/documentation" className="text-link">All manuals</Link>}
        {!mobile && product && <Link to={productPath} className="text-link">Open Product map</Link>}
      </div>
      <div className="manual-heading">
        <div className="page-header">
          <h1>{name ? name + ' Manual' : 'Documentation'}</h1>
          {!!ordered.length && <p>{ordered.length - reviewCount}{mobile ? '/' : ' of '}{ordered.length} {mobile ? '' : 'chapters '}approved
            {' · '}{mobile ? 'Rev' : 'Revision'} {edition?.revision} · {labels[locale] ?? locale}</p>}
        </div>
        {!!ordered.length && <div className="manual-actions">
          {mobile ? <Button disabled={locked} onClick={() => setPanel('Chapters')} iconEnd="chevron-down">
            Chapters ({number}/{ordered.length})
          </Button> : <>{reviewLink}{languagePicker}</>}
          <Button variant={canApprove ? 'secondary' : 'primary'} disabled={locked || !pdf.canExport}
            aria-describedby="manual-export-hint" onClick={() => action('export')}>Export PDF</Button>
        </div>}
      </div>
      {!!ordered.length && <div className="manual-audience-bar">
        {mobile ? (reviewOnly ? <Button variant="link" disabled={locked} onClick={() => filter(false)}>← All chapters ({scoped.length})</Button> : reviewLink)
          : <Tabs label="Audience" tabs={tabs} selected={audience} idBase="manual-audience" activation="manual"
            onSelect={value => showChapters(value, locale)} />}
        {scopeHint}
      </div>}
    </header>
    {error && !draft && <Notice tone="danger" title={error} actions={<Button disabled={locked} onClick={refresh}>Reload</Button>} />}
    <Toast open={!!message} message={message} onDismiss={() => setMessage('')} />
    {!edition && !error && <p role="status">Loading manual…</p>}
    {edition && !chapters.length && <EmptyState icon="document" title="No chapters yet"
      body="Ask your connected agent to draft this manual from the Product map." />}
    {!!chapters.length && <div className="manual-layout" role={mobile ? undefined : 'tabpanel'}
      aria-labelledby={mobile ? undefined : 'manual-audience-' + audience} id={'manual-audience-' + audience + '-panel'}>
      {!mobile && nav}
      <article className="manual-reader" ref={reader} tabIndex={-1} aria-busy={!!id && !chapter && !error}>
        {chapter && body ? <div key={chapter.id} className="manual-stack">
          <header className="manual-chapter-head">
            <div className="manual-meta">
              <span className="manual-eyebrow">{labels[chapter.audience]}
                {chapter.topic && ' · ' + chapter.topic.replace(/-/g, ' ')}
                {!mobile && ' · Verified ' + body.verifiedAt}
              </span>
              <Badge tone={chapter.status === 'approved' ? 'success' : chapter.status === 'rejected' ? 'danger' : 'warning'}>
                {labels[chapter.status]}
              </Badge>
            </div>
            <h2 lang={locale}>{body.title}</h2>
            {!draft && <div className="manual-actions">
              {chapter.original && <Button disabled={busy} onClick={() => setPanel('Compare')}>Compare changes</Button>}
              {chapter.status !== 'approved' && <Button variant="primary" disabled={busy || !canApprove}
                aria-describedby={chapter.gaps.length ? 'manual-gaps' : undefined} onClick={() => action('approve')}>Approve</Button>}
              <Button disabled={busy} onClick={() => setDraft({ title: body.title, text: body.text, example: body.example })}>Edit</Button>
              <Button variant="quiet" disabled={busy || chapter.status === 'rejected'} onClick={() => action('reject')}>Reject</Button>
            </div>}
          </header>
          {!!chapter.gaps.length && <div id="manual-gaps" className="manual-stack">
            {chapter.gaps.map(describeGap).map(gap => <div className="manual-callout manual-warning" key={gap.raw}>
              <h3>Blocking approval · {gap.title} (<span>{gap.raw}</span>)</h3>
              <p>{gap.detail}</p>
              {gap.actionRoute && <Link className="text-link" to={gap.actionRoute === 'workflows' ? projectPath + '/workflows' : productPath}>
                {gap.actionLabel} →
              </Link>}
            </div>)}
          </div>}
          {draft ? <form className="manual-stack" onSubmit={e => { e.preventDefault(); void action(draft); }}>
            <Field label="Title" value={draft.title} maxLength={160} required autoFocus disabled={busy}
              onChange={e => setDraft({ ...draft, title: e.target.value })} />
            <Field as="textarea" label="Chapter" rows={12} value={draft.text} required maxLength={50000} disabled={busy}
              onChange={e => setDraft({ ...draft, text: e.target.value })} />
            <Field as="textarea" label="Example" rows={4} value={draft.example} required maxLength={3000} disabled={busy}
              onChange={e => setDraft({ ...draft, example: e.target.value })} />
            {error && <Notice tone="danger" title={error} />}
            <div className="manual-actions">
              <Button variant="primary" type="submit" disabled={busy}>Save draft</Button>
              <Button type="button" disabled={busy} onClick={() => setDraft(undefined)}>Cancel</Button>
            </div>
          </form> : <>
            <ManualProse chapter={chapter} />
            <div className="manual-callout">
              <h3>Example</h3>
              <p lang={locale}>{body.example}</p>
            </div>
          </>}
          <Illustrations chapter={chapter} />
          <details className="manual-sources">
            <summary>Verified sources ({body.sources.length}) · Checked {body.verifiedAt}</summary>
            <div>
              {body.sources.map(source => {
                const item = formatSourceItem(source, productPath);
                return item.href ? <Link key={source} className="text-link" to={item.href}>{item.label}</Link> : <span key={source}>{item.label}</span>;
              })}
              {!body.sources.length && 'No verified sources yet.'}
            </div>
          </details>
          <footer className="manual-footer">
            <span>Chapter {number} of {ordered.length} · {labels[chapter.status]}</span>
            <div className="manual-actions">
              {position > 0 && <Button disabled={locked} onClick={() => selectChapter(visible[position - 1].id)}>← Previous</Button>}
              {position + 1 < visible.length && <Button disabled={locked} onClick={() => selectChapter(visible[position + 1].id)}>Next chapter →</Button>}
              {reviewOnly && <Button disabled={locked} onClick={() => filter(false)}>All chapters</Button>}
            </div>
          </footer>
          {chapter.original && <ManualCompareDialog open={panel === 'Compare'} onClose={close} current={body}
            original={chapter.original} audience={labels[chapter.audience]} revision={edition!.revision} locale={locale} accentColor={accent} />}
        </div> : id ? (!error && <p role="status">Loading chapter…</p>) : <EmptyState icon="document" title="No chapters need review"
          action={<Button onClick={() => filter(false)}>All chapters</Button>} />}
      </article>
      {mobile && <Dialog title="Chapters" open={panel === 'Chapters'} accentColor={accent} onClose={close}>{nav}</Dialog>}
    </div>}
    {mobile && <div className="manual-breadcrumbs">
      <Link className="text-link" to="/documentation">← All manuals</Link>
      {product && <Link className="text-link" to={productPath}>Open Product map</Link>}
    </div>}
  </div>;
}

function ManualProse({ chapter }: { chapter: Detail }) {
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  search.set('chapter', chapter.id);
  const [intro, ...sections] = chapterSections(chapter.body.text);

  // A shared link can arrive before the async chapter content exists.
  useEffect(() => {
    if (!location.hash.startsWith('#manual-section-')) return;
    const heading = document.getElementById(location.hash.slice(1));
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start' });
  }, [location]);

  return <div className="manual-prose" lang={chapter.locale}>
    {intro.text && <MarkdownContent variant="manual" content={intro.text} />}
    {sections.length > 1 && <nav className="manual-index" aria-label="In this chapter">
      <h3 className="manual-eyebrow" lang="en">In this chapter</h3>
      {sections.map(section => <Link className="text-link" key={section.id}
        to={{ search: search.toString(), hash: '#' + section.id }}>{section.title}</Link>)}
    </nav>}
    {!!sections.length && <div>{sections.map(section => <section key={section.id}>
      <h3 id={section.id} tabIndex={-1}>{section.title}</h3>
      <MarkdownContent variant="manual" content={section.text} />
    </section>)}</div>}
  </div>;
}

function Illustrations({ chapter }: { chapter: Detail }) {
  const { steps, figures } = chapter.body;
  const missing = chapter.gaps.includes('Recorded steps');
  const captured = steps.filter(step => step.image).length;
  return <>
    {figures.map(f => <figure key={f.ref} className="manual-figure">
      {f.image ? <img src={f.image} alt={f.caption} /> : <Notice tone="warning" title="Image unavailable" />}
      <figcaption lang={chapter.locale}>{f.caption}{f.version && ' · ' + f.version}{f.labels && ' · ' + f.labels.join(' → ')}</figcaption>
    </figure>)}
    {(steps.length > 0 || missing) && <section className="manual-steps">
      <div className="manual-actions">
        <h3>Walkthrough steps</h3>
        {!!steps.length && <Badge tone={missing || captured < steps.length ? 'warning' : 'success'}>{captured} {captured === 1 ? 'capture' : 'captures'}</Badge>}
      </div>
      {steps.map((step, i) => <figure key={i}>
        <figcaption className="manual-step-card" lang={chapter.locale}>
          <span className="manual-step-number">{i + 1}</span>
          <div><strong>{step.action}</strong><p>{step.result}</p></div>
        </figcaption>
        {step.image ? <div className="manual-step">
          <img src={step.image} alt={step.action} />
          {step.x != null && step.y != null && <span className="manual-step-hotspot" aria-hidden="true"
            style={{ left: step.x + '%', top: step.y + '%' }}>{i + 1}</span>}
        </div> : <p className="manual-missing">{missing ? 'Missing capture' : 'Capture unavailable'} · Check the recorded steps and sources.</p>}
      </figure>)}
      {missing && captured === steps.length && <p className="manual-missing"><strong>Missing capture</strong> · Record the missing steps in Workflows.</p>}
    </section>}
  </>;
}
