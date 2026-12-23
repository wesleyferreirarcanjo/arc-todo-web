import { useState } from 'react';
import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { DesignPresentationLinkSecret } from '../../types/design';
import { Badge, Button, Dialog, EmptyState, Field, GroupLabel, ListRow, Notice } from 'arc-frontend/react';
import { LinkCreatedPanel, PresentationLinks } from './PresentationLinks';
import { PresentationSlides, SlideImage, SlidePicker, slideName } from './PresentationSlides';
import { SaveIndicator } from './SaveIndicator';
import { useBoardCatalog, usePresentations, type PresentPage } from './usePresentations';
import '../../styles/design-present.css';

interface PresentDialogProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  projectId: string;
  /** Design pages; boards are loaded on open when absent. */
  pages: PresentPage[];
}

const updated = (iso: string | null) => (iso ? `Updated ${formatAnalyticsRelativeTime(iso).toLowerCase()}` : 'Not updated yet');

export function PresentDialog({ open, onClose, orgId, projectId, pages }: PresentDialogProps) {
  const deck = usePresentations(orgId, projectId, open);
  const { catalog, error: catalogError } = useBoardCatalog(orgId, projectId, pages, open);
  const [secret, setSecret] = useState<DesignPresentationLinkSecret | null>(null);
  const [selected, setSelected] = useState(0);
  const [picking, setPicking] = useState(false);
  const [linkForm, setLinkForm] = useState(false);
  const [busy, setBusy] = useState<'open' | 'create' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const phone = useMediaQuery('(max-width: 40em)');
  const current = deck.current;

  async function run(kind: 'open' | 'create' | 'pdf', job: () => Promise<void>, fallback: string) {
    setBusy(kind);
    setError(null);
    if (kind !== 'pdf') {
      // Opening another deck starts its panels fresh.
      setSelected(0);
      setPicking(false);
      setLinkForm(false);
    }
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : fallback);
    } finally {
      setBusy(null);
    }
  }

  async function close() {
    setSecret(null);
    await deck.flush();
    onClose();
  }

  const view = secret ? 'created' : current ? 'deck' : 'list';
  const title = view === 'created' ? 'Link created' : view === 'deck' ? current!.title || 'Untitled presentation' : 'Presentations';
  const fresh = Boolean(current?.built_at && !current.stale);
  const source = { orgId, projectId, presentationId: current?.id ?? '', builtAt: fresh ? current!.built_at : null };
  const slideCount = (n: number) => (n === 1 ? '1 slide' : `${n} slides`);
  const changed = view === 'deck' && current!.built_at && current!.stale
    ? <Badge tone="warning">Changed since last update</Badge> : undefined;
  const description = secret ? `Expires ${new Date(secret.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : current ? `${slideCount(current.slides.length)} · ${updated(current.built_at)}` : undefined;

  return (
    <Dialog open={open} onClose={() => void close()} title={title} description={description}
      size={view === 'created' ? 'sm' : undefined} className={view === 'deck' ? 'present-dialog' : undefined}
      header={phone ? undefined : changed}
      footer={view === 'created' ? <Button variant="primary" onClick={() => setSecret(null)}>Done</Button> : undefined}>
      <div key={view} className="present-view">
        {view === 'created' && <LinkCreatedPanel secret={secret!} />}

        {view === 'list' && (
          <>
            {deck.list === null && !deck.listError && <p className="present-note" role="status">Loading presentations…</p>}
            {deck.listError && (
              <Notice tone="danger" title={deck.listError}
                actions={<Button size="sm" onClick={() => void deck.loadList()}>Retry</Button>} />
            )}
            {deck.list && deck.list.length === 0 && (
              <EmptyState icon="present" level={3} title="No presentations yet"
                body="Pick boards, put them in order, and share them as a PDF or a link." />
            )}
            {deck.list && deck.list.length > 0 && (
              <ul className="present-list">
                {deck.list.map((p) => (
                  <li key={p.id}>
                    <ListRow title={p.title || 'Untitled presentation'} disabled={busy === 'open'}
                      detail={`${slideCount(p.slide_count)} · ${updated(p.built_at)}${p.stale && p.built_at ? ' · Changed since last update' : ''}`}
                      onClick={() => void run('open', () => deck.openPresentation(p.id), 'The presentation could not be opened.')} />
                  </li>
                ))}
              </ul>
            )}
            {error && <Notice tone="danger" title={error} />}
            {deck.list && (
              <div className="present-actions">
                <Button variant="primary" busy={busy === 'create'}
                  onClick={() => void run('create', () => deck.create('Untitled presentation'), 'The presentation could not be created.')}>
                  New presentation
                </Button>
              </div>
            )}
          </>
        )}

        {view === 'deck' && current && (
          <>
            {phone && changed && <div>{changed}</div>}
            <div className="present-bar">
              <Button variant="quiet" size="sm" icon="arrow-left" onClick={() => void deck.closePresentation()}>All presentations</Button>
              <SaveIndicator status={deck.save.status === 'error' ? 'conflict' : deck.save.status} />
            </div>
            {deck.save.status === 'error' && (
              <Notice tone="danger" title={deck.save.error}
                actions={<Button size="sm" onClick={() => void deck.flush()}>Retry</Button>} />
            )}

            <Field label="Title" value={current.title} maxLength={120} onChange={(e) => deck.edit({ title: e.target.value })} />

            {current.warnings.length > 0 && (
              <ul className="present-warnings" aria-label="Warnings">
                {current.warnings.map((w) => <li key={w}><Notice tone="warning" title={w} /></li>)}
              </ul>
            )}

            <div className="present-workspace">
              <section className="present-column" aria-label="Slides">
                <GroupLabel level={3} text="Slides" meta={String(current.slides.length)} />
                <PresentationSlides slides={current.slides} catalog={catalog} source={source} selected={selected}
                  onSelect={setSelected} onChange={(slides) => deck.edit({ slides })} />
                {picking ? (
                  <SlidePicker catalog={catalog} error={catalogError} slides={current.slides} onCancel={() => setPicking(false)}
                    onAdd={(added) => { deck.edit({ slides: [...current.slides, ...added] }); setPicking(false); }} />
                ) : (
                  <Button variant="quiet" size="sm" icon="plus" onClick={() => setPicking(true)}>Add slides</Button>
                )}
              </section>
              <section className="present-column" aria-label="Selected slide">
                <GroupLabel level={3} text="Preview"
                  meta={current.slides[selected] ? `${selected + 1} / ${current.slides.length}` : undefined} />
                {current.slides[selected]
                  ? <SlideImage className="present-preview-image" source={source} n={selected + 1}
                      label={slideName(current.slides[selected], catalog)} />
                  : <span className="present-preview-image is-placeholder">Add slides to see a preview</span>}
                {deck.buildError && (
                  <Notice tone="danger" title={deck.buildError}
                    actions={<Button size="sm" onClick={() => void deck.build()}>Retry</Button>} />
                )}
                {error && <Notice tone="danger" title={error} />}
                <div className="present-actions present-build">
                  {!fresh && (
                    <Button variant="primary" disabled={current.slides.length === 0} busy={deck.building}
                      onClick={() => void deck.build()}>
                      Update presentation
                    </Button>
                  )}
                  <Button disabled={!current.built_at} busy={busy === 'pdf'}
                    aria-describedby={current.built_at ? undefined : 'present-pdf-hint'}
                    onClick={() => void run('pdf', deck.downloadPdf, 'The PDF could not be downloaded.')}>
                    Download PDF
                  </Button>
                  {!current.built_at && <span className="present-meta" id="present-pdf-hint">Update the presentation first</span>}
                </div>
              </section>
            </div>

            <section className="present-column" aria-label="Links">
              <GroupLabel level={3} text="Links" meta={deck.links.length ? String(deck.links.length) : undefined} />
              <PresentationLinks links={deck.links} formOpen={linkForm} onFormOpenChange={setLinkForm}
                onRevoke={deck.revoke}
                onCreate={async (input) => {
                  setSecret(await deck.createLink(input));
                  setLinkForm(false);
                }} />
              {current.built_at && !linkForm && (
                <Button variant={fresh ? 'primary' : 'secondary'} onClick={() => setLinkForm(true)}>Create link</Button>
              )}
            </section>
          </>
        )}
      </div>
    </Dialog>
  );
}
