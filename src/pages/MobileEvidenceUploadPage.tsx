import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from 'arc-frontend/react';
import { ErrorAlert } from '../components/ErrorAlert';
import { BrandMarkIcon } from '../components/icons';
import { API_BASE_URL } from '../lib/api/client';

interface UploadContext {
  displayId: string;
  taskTitle: string;
  stepLabel: string;
  expiresAt: string;
}

type Phase = 'loading' | 'invalid' | 'ready' | 'uploading' | 'done';

const INVALID_COPY =
  'This upload link expired or is not valid. Generate a new QR code in Arc Extension and scan it again.';

/** Public phone page for the QR code. Uses only the scoped upload token, never a user login. */
export function MobileEvidenceUploadPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [phase, setPhase] = useState<Phase>(token ? 'loading' : 'invalid');
  const [context, setContext] = useState<UploadContext | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(0);

  useEffect(() => {
    document.title = 'Send evidence · Arc Todo';
    return () => {
      document.title = 'Arc Todo';
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetch(`${API_BASE_URL}/mobile-evidence-upload/context`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('invalid');
        return (await res.json()) as UploadContext;
      })
      .then((data) => {
        if (cancelled) return;
        setContext(data);
        setPhase('ready');
      })
      .catch(() => {
        if (!cancelled) setPhase('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (files.length === 0) {
      setError('Choose at least one photo or video.');
      return;
    }
    setError(null);
    setSent(0);
    setPhase('uploading');
    for (const [index, file] of files.entries()) {
      const form = new FormData();
      form.append('file', file);
      // Motivo becomes one task comment, so it rides with the first file only.
      if (index === 0 && motivo.trim()) form.append('caption', motivo.trim());
      try {
        const res = await fetch(`${API_BASE_URL}/mobile-evidence-upload/files`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        if (res.status === 401) {
          setPhase('invalid');
          return;
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(data.message ?? 'The file could not be uploaded.');
        }
      } catch (err) {
        setError(
          `${err instanceof Error ? err.message : 'The file could not be uploaded.'} ${index} of ${files.length} sent. Try again.`,
        );
        setFiles(files.slice(index));
        setPhase('ready');
        return;
      }
      setSent(index + 1);
    }
    setFiles([]);
    setMotivo('');
    setPhase('done');
  }

  return (
    <main className="login-page">
      <div className="login-stage">
        <div className="login-card">
          <BrandMarkIcon className="arc-icon login-mark" />
          {phase === 'loading' && (
            <p className="status-message" aria-live="polite">
              Checking your link…
            </p>
          )}
          {phase === 'invalid' && (
            <>
              <h1>Link not valid</h1>
              <ErrorAlert>{INVALID_COPY}</ErrorAlert>
            </>
          )}
          {phase === 'done' && (
            <>
              <h1>Evidence sent</h1>
              <p className="status-message" aria-live="polite">
                {sent} {sent === 1 ? 'file' : 'files'} attached to {context?.displayId}. Check the step on your
                computer.
              </p>
              <Button variant="primary" onClick={() => setPhase('ready')}>
                Send more
              </Button>
            </>
          )}
          {(phase === 'ready' || phase === 'uploading') && context && (
            <form onSubmit={submit}>
              <h1>{context.displayId}</h1>
              <p className="subtitle">{context.stepLabel}</p>
              {error && <ErrorAlert>{error}</ErrorAlert>}
              <label className="field-label" htmlFor="mobile-evidence-files">
                Photos or videos
              </label>
              <input
                id="mobile-evidence-files"
                type="file"
                accept="image/*,video/*"
                multiple
                disabled={phase === 'uploading'}
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
              <label className="field-label" htmlFor="mobile-evidence-motivo">
                Motivo (optional)
              </label>
              <textarea
                id="mobile-evidence-motivo"
                maxLength={500}
                rows={3}
                value={motivo}
                disabled={phase === 'uploading'}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <Button variant="primary" type="submit" disabled={phase === 'uploading'}>
                {phase === 'uploading' ? `Sending ${sent + 1} of ${files.length}…` : 'Send evidence'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
