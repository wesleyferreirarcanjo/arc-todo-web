import { useEffect, useId, useState, type FormEvent } from 'react';
import { linkLabel, presentUrl } from '../../lib/design/presentation';
import type { DesignPresentationLink, DesignPresentationLinkSecret } from '../../types/design';
import { Button } from 'arc-frontend/react';
import { ConfirmDialog } from '../ConfirmDialog';
import { CopyIcon } from '../icons';
import { Select } from '../Select';

const EXPIRY_OPTIONS = [
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
];

function errorText(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

interface LinksProps {
  links: DesignPresentationLink[];
  formOpen: boolean;
  onFormOpenChange: (open: boolean) => void;
  onCreate: (input: { expires_in_days: number; allow_pdf: boolean }) => Promise<void>;
  onRevoke: (linkId: string) => Promise<void>;
}

export function PresentationLinks({ links, formOpen, onFormOpenChange, onCreate, onRevoke }: LinksProps) {
  const expiryId = useId();
  const [days, setDays] = useState('7');
  const [allowPdf, setAllowPdf] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<DesignPresentationLink | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      await onCreate({ expires_in_days: Number(days), allow_pdf: allowPdf });
      setDays('7');
      setAllowPdf(false);
    } catch (err) {
      setCreateError(errorText(err, 'The link could not be created.'));
    } finally {
      setCreating(false);
    }
  }

  async function confirmRevoke() {
    if (!revoking) return;
    setRevokeBusy(true);
    setRevokeError(null);
    try {
      await onRevoke(revoking.id);
      setRevoking(null);
    } catch (err) {
      setRevoking(null);
      setRevokeError(errorText(err, 'The link could not be revoked.'));
    } finally {
      setRevokeBusy(false);
    }
  }

  return (
    <>
      {links.length === 0 && !formOpen && <p className="status-message">No links yet</p>}
      {links.length > 0 && (
        <ul className="present-links">
          {links.map((link) => (
            <li key={link.id} className={`present-link is-${link.state}`}>
              <span>
                {linkLabel(link)}
                {link.allow_pdf && <span className="present-meta"> · PDF download on</span>}
              </span>
              {(link.state === 'active' || link.state === 'locked') && (
                <Button variant="quiet" size="sm" onClick={() => setRevoking(link)}>Revoke</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {revokeError && <p className="alert alert-error" role="alert">{revokeError}</p>}

      {formOpen && (
        <form className="present-link-form" onSubmit={(e) => void submit(e)} aria-label="New link">
          <label htmlFor={expiryId}>Expires in</label>
          <Select id={expiryId} value={days} options={EXPIRY_OPTIONS} onChange={setDays} />
          <label className="checkbox-field">
            <input type="checkbox" checked={allowPdf} onChange={(e) => setAllowPdf(e.target.checked)} />
            Let viewers download the PDF
          </label>
          {createError && <p className="alert alert-error" role="alert">{createError}</p>}
          <div className="present-actions">
            <Button variant="primary" type="submit" size="sm" className="present-busy" disabled={creating} busy={creating}>
              <span>{creating ? 'Creating…' : 'Create'}</span>
              <span aria-hidden="true">Creating…</span>
            </Button>
            <Button variant="quiet" size="sm" disabled={creating} onClick={() => onFormOpenChange(false)}>Cancel</Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={revoking !== null}
        title="Revoke this link?"
        description="People with this link will no longer be able to open the presentation."
        confirmLabel="Revoke link"
        variant="danger"
        loading={revokeBusy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => setRevoking(null)}
      />
    </>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const [status, setStatus] = useState<'copied' | 'failed'>();

  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus(undefined), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div className="present-copy">
      <label htmlFor={id}>{label}</label>
      <div className="present-copy-row">
        <input id={id} readOnly value={value} onFocus={(e) => e.target.select()} spellCheck={false} />
        <button type="button" className="icon-btn" aria-label={`Copy ${label.toLowerCase()}`} title={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setStatus('copied');
            } catch {
              setStatus('failed');
            }
          }}>
          <CopyIcon className="icon-btn-glyph" />
        </button>
        <span className="present-meta" aria-live="polite">
          {status === 'copied' ? 'Copied' : status === 'failed' ? 'Select the text and copy it' : ''}
        </span>
      </div>
    </div>
  );
}

/** Shown once after create. The parent drops `secret` when this closes. */
export function LinkCreatedPanel({ secret, onDone }: { secret: DesignPresentationLinkSecret; onDone: () => void }) {
  return (
    <div className="present-created">
      <CopyField label="Address" value={presentUrl(secret.token)} />
      <CopyField label="Password" value={secret.password} />
      <p className="present-note">The password is shown only now.</p>
      <div className="present-actions">
        <Button variant="primary" onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}
