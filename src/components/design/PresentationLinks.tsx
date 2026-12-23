import { useEffect, useState, type FormEvent } from 'react';
import { linkLabel, presentUrl } from '../../lib/design/presentation';
import type { DesignPresentationLink, DesignPresentationLinkSecret } from '../../types/design';
import { Button, Checkbox, ConfirmDialog, Field, ListRow, Notice, Select } from 'arc-frontend/react';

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
      {links.length === 0 && !formOpen && <p className="present-note">No links yet</p>}
      {links.length > 0 && (
        <ul className="present-links">
          {links.map((link) => (
            <li key={link.id}>
              <ListRow inset="none" title={linkLabel(link)} detail={link.allow_pdf ? 'PDF download on' : undefined} />
              {(link.state === 'active' || link.state === 'locked') && (
                <Button variant="quiet-danger" size="sm" onClick={() => setRevoking(link)}>Revoke</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {revokeError && <Notice tone="danger" title={revokeError} />}

      {formOpen && (
        <form className="present-link-form" onSubmit={(e) => void submit(e)} aria-label="New link">
          <Select label="Expires in" value={days} options={EXPIRY_OPTIONS} onSelect={setDays} />
          <Checkbox label="Let viewers download the PDF" checked={allowPdf} onChange={(e) => setAllowPdf(e.target.checked)} />
          {createError && <Notice tone="danger" title={createError} />}
          <div className="present-actions">
            <Button variant="primary" type="submit" size="sm" busy={creating}>Create</Button>
            <Button variant="quiet" size="sm" disabled={creating} onClick={() => onFormOpenChange(false)}>Cancel</Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={revoking !== null}
        title="Revoke this link?"
        description="People with this link will no longer be able to open the presentation."
        confirmLabel="Revoke link"
        danger
        busy={revokeBusy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => setRevoking(null)}
      />
    </>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState<'copied' | 'failed'>();

  useEffect(() => {
    if (status !== 'copied') return;
    const timer = setTimeout(() => setStatus(undefined), 1800);
    return () => clearTimeout(timer);
  }, [status]);

  return (
    <div className="present-copy">
      <Field label={label} readOnly value={value} onFocus={(e) => e.target.select()} spellCheck={false} />
      <Button aria-label={`Copy ${label.toLowerCase()}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus('copied');
          } catch {
            setStatus('failed');
          }
        }}>
        Copy
      </Button>
      <span className="present-meta" aria-live="polite">
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Select the text and copy it' : ''}
      </span>
    </div>
  );
}

/** Shown once after create. The parent drops `secret` when this closes. */
export function LinkCreatedPanel({ secret }: { secret: DesignPresentationLinkSecret }) {
  return (
    <>
      <CopyField label="Address" value={presentUrl(secret.token)} />
      <CopyField label="Password" value={secret.password} />
      <p className="present-note">The password is shown only now.</p>
    </>
  );
}
