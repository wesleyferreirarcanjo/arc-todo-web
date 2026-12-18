import { useState } from 'react';
import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import type { DesignPresentationLinkSecret } from '../../types/design';
import { Button } from '../Button';
import { BackIcon } from '../icons';
import { Modal } from '../Modal';
import { LinkCreatedPanel, PresentationLinks } from './PresentationLinks';
import { PresentationSlides, SlideImage, SlidePicker, slideName } from './PresentationSlides';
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
  const status = deck.save.status;

  return (
    <Modal open={open} onClose={() => void close()} title={title} titleId="present-dialog-title" className="present-dialog">
      <div key={view} className="present-view">
        {view === 'created' && <LinkCreatedPanel secret={secret!} onDone={() => setSecret(null)} />}

        {view === 'list' && (
          <>
            {deck.list === null && !deck.listError && <p className="status-message" role="status">Loading presentations…</p>}
            {deck.listError && (
              <div className="alert alert-error" role="alert">
                {deck.listError} <Button variant="link" size="sm" onClick={() => void deck.loadList()}>Retry</Button>
              </div>
            )}
            {deck.list && deck.list.length === 0 && (
              <div className="present-empty">
                <h3>No presentations yet</h3>
                <p>Pick boards, put them in order, and share them as a PDF or a link.</p>
              </div>
            )}
            {deck.list && deck.list.length > 0 && (
              <ul className="present-list">
                {deck.list.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="present-list-item" disabled={busy === 'open'}
                      onClick={() => void run('open', () => deck.openPresentation(p.id), 'The presentation could not be opened.')}>
                      <span className="present-list-title">{p.title || 'Untitled presentation'}</span>
                      <span className="present-meta">
                        {p.slide_count === 1 ? '1 slide' : `${p.slide_count} slides`} · {updated(p.built_at)}
                        {p.stale && p.built_at ? ' · Changed since last update' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="alert alert-error" role="alert">{error}</p>}
            {deck.list && (
              <div className="present-actions">
                <Button disabled={busy === 'create'} aria-busy={busy === 'create'}
                  onClick={() => void run('create', () => deck.create('Untitled presentation'), 'The presentation could not be created.')}>
                  New presentation
                </Button>
              </div>
            )}
          </>
        )}

        {view === 'deck' && current && (
          <>
            <div className="present-bar">
              <Button variant="quiet" size="sm" onClick={() => void deck.closePresentation()}>
                <BackIcon /> All presentations
              </Button>
              <span className={`design-save design-save-${status === 'error' ? 'error' : status}`} role="status" aria-live="polite">
                <span className="design-save-dot" aria-hidden="true" />
                {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : 'Not saved'}
              </span>
            </div>
            {status === 'error' && (
              <div className="alert alert-error" role="alert">
                {deck.save.error} <Button variant="link" size="sm" onClick={() => void deck.flush()}>Retry</Button>
              </div>
            )}

            <label>
              Title
              <input value={current.title} maxLength={120} onChange={(e) => deck.edit({ title: e.target.value })} />
            </label>

            {current.warnings.length > 0 && (
              <ul className="present-warnings" aria-label="Warnings">
                {current.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}

            <section className="present-workspace" aria-labelledby="present-slides-heading">
              <div className="present-slides-col">
                <h3 id="present-slides-heading">Slides</h3>
                <PresentationSlides slides={current.slides} catalog={catalog} source={source} selected={selected}
                  onSelect={setSelected} onChange={(slides) => deck.edit({ slides })} />
                {picking ? (
                  <SlidePicker catalog={catalog} error={catalogError} slides={current.slides} onCancel={() => setPicking(false)}
                    onAdd={(added) => { deck.edit({ slides: [...current.slides, ...added] }); setPicking(false); }} />
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>Add slides</Button>
                )}
              </div>
              <div className="present-preview" aria-label="Selected slide">
                {current.slides[selected]
                  ? <SlideImage className="present-preview-image" source={source} n={selected + 1}
                      label={slideName(current.slides[selected], catalog)} />
                  : <span className="present-preview-image is-placeholder">Add slides to see a preview</span>}
              </div>
            </section>

            {deck.buildError && (
              <div className="alert alert-error" role="alert">
                {deck.buildError} <Button variant="link" size="sm" onClick={() => void deck.build()}>Retry</Button>
              </div>
            )}
            {error && <p className="alert alert-error" role="alert">{error}</p>}

            <div className="present-actions">
              {!fresh && (
                <Button className="present-busy" disabled={deck.building || current.slides.length === 0}
                  aria-busy={deck.building} onClick={() => void deck.build()}>
                  <span>{deck.building ? 'Updating…' : 'Update presentation'}</span>
                  <span aria-hidden="true">Update presentation</span>
                </Button>
              )}
              {current.built_at && (
                <Button variant={fresh ? 'primary' : 'secondary'} onClick={() => setLinkForm(true)}>Create link</Button>
              )}
              <Button variant="secondary" className="present-busy" disabled={!current.built_at || busy === 'pdf'}
                aria-busy={busy === 'pdf'} aria-describedby={current.built_at ? undefined : 'present-pdf-hint'}
                onClick={() => void run('pdf', deck.downloadPdf, 'The PDF could not be downloaded.')}>
                <span>{busy === 'pdf' ? 'Downloading…' : 'Download PDF'}</span>
                <span aria-hidden="true">Downloading…</span>
              </Button>
              <span className="present-meta" id="present-pdf-hint">
                {!current.built_at ? 'Update the presentation first'
                  : current.stale ? 'Changed since last update' : updated(current.built_at)}
              </span>
            </div>

            <section className="present-links-section" aria-labelledby="present-links-heading">
              <h3 id="present-links-heading">Links</h3>
              <PresentationLinks links={deck.links} formOpen={linkForm} onFormOpenChange={setLinkForm}
                onRevoke={deck.revoke}
                onCreate={async (input) => {
                  setSecret(await deck.createLink(input));
                  setLinkForm(false);
                }} />
            </section>
          </>
        )}
      </div>
    </Modal>
  );
}
