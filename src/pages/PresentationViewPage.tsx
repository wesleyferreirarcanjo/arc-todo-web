import {
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useParams } from 'react-router-dom';
import { Badge, Button, Field, Notice } from 'arc-frontend/react';
import {
  fetchPresentationPdf,
  fetchPresentationSlide,
  listPresentationSlides,
  PresentationError,
  type PresentationSession,
  type PresentationSlide,
  unlockPresentation,
} from '../lib/api/presentation';
import { copyFor } from '../lib/presentationCopy';
import '../styles/presentation-view.css';

type Phase = 'ask' | 'checking' | 'locked-out' | 'viewing' | 'unavailable';

const STORAGE_PREFIX = 'arc-present:';
const SWIPE_PX = 48;
const SKELETON_DELAY_MS = 300;

// sessionStorage keeps the access token across a reload in the same tab only;
// never localStorage, so closing the tab ends the session.
function readStored(token: string): PresentationSession | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_PREFIX + token);
    return raw ? (JSON.parse(raw) as PresentationSession) : null;
  } catch {
    return null;
  }
}

/** Outside viewer page for a Design presentation link. No Arc Todo login. */
export function PresentationViewPage() {
  const { token = '' } = useParams();
  const copy = useMemo(() => copyFor(typeof navigator === 'undefined' ? 'en' : navigator.language), []);
  const storageKey = STORAGE_PREFIX + token;

  const [session, setSession] = useState<PresentationSession | null>(() => readStored(token));
  const [phase, setPhase] = useState<Phase>(() => (readStored(token) ? 'viewing' : 'ask'));
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [slides, setSlides] = useState<PresentationSlide[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [pdfPending, setPdfPending] = useState(false);

  // Object URLs for the current and next slide. The ref is the source of
  // truth (URLs must be revoked exactly once); `rerender` repaints on arrival.
  const cacheRef = useRef(new Map<number, string>());
  const pendingRef = useRef(new Set<number>());
  const failedRef = useRef(new Set<number>());
  const wantedRef = useRef<number[]>([]);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [skeletonFor, setSkeletonFor] = useState<number | null>(null);

  const navRef = useRef<HTMLElement>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);

  const dropCache = useCallback(() => {
    for (const objectUrl of cacheRef.current.values()) URL.revokeObjectURL(objectUrl);
    cacheRef.current.clear();
    pendingRef.current.clear();
    failedRef.current.clear();
  }, []);

  /** 401 → back to the password with a notice; 404 → not available. */
  const handleAccessError = useCallback(
    (error: unknown): boolean => {
      if (!(error instanceof PresentationError)) return false;
      if (error.status !== 401 && error.status !== 404) return false;
      sessionStorage.removeItem(storageKey);
      dropCache();
      setSession(null);
      setSlides(null);
      if (error.status === 401) {
        setNotice(copy.sessionEnded);
        setPhase('ask');
      } else {
        setPhase('unavailable');
      }
      return true;
    },
    [copy, dropCache, storageKey],
  );

  useEffect(() => {
    const html = document.documentElement;
    const previousLang = html.lang;
    html.lang = copy.lang;
    return () => {
      html.lang = previousLang;
      document.title = 'Arc Todo';
    };
  }, [copy.lang]);

  useEffect(() => {
    document.title = session?.title ?? copy.title;
  }, [session, copy.title]);

  useEffect(() => dropCache, [dropCache]);

  // Slide list for the unlocked session.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    setListFailed(false);
    listPresentationSlides(token, session.access)
      .then((list) => {
        if (!cancelled) setSlides(list);
      })
      .catch((error: unknown) => {
        if (cancelled || handleAccessError(error)) return;
        console.error('Presentation slide list failed', error);
        setListFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [session, token, handleAccessError]);

  const total = slides?.length ?? 0;
  const current = slides && total > 0 ? slides[Math.min(index, total - 1)] : null;

  // Keep the current slide plus the next one; revoke everything else.
  useEffect(() => {
    if (!session || !slides || !current) return;
    const position = slides.indexOf(current);
    const wanted = [current.n];
    if (position + 1 < slides.length) wanted.push(slides[position + 1].n);
    wantedRef.current = wanted;

    const cache = cacheRef.current;
    for (const [n, objectUrl] of cache) {
      if (!wanted.includes(n)) {
        URL.revokeObjectURL(objectUrl);
        cache.delete(n);
      }
    }
    for (const n of [...failedRef.current]) {
      if (!wanted.includes(n)) failedRef.current.delete(n);
    }

    for (const n of wanted) {
      if (cache.has(n) || pendingRef.current.has(n) || failedRef.current.has(n)) continue;
      pendingRef.current.add(n);
      fetchPresentationSlide(token, session.access, n)
        .then((blob) => {
          if (!pendingRef.current.delete(n) || !wantedRef.current.includes(n)) return;
          cache.set(n, URL.createObjectURL(blob));
          rerender();
        })
        .catch((error: unknown) => {
          if (!pendingRef.current.delete(n)) return;
          if (handleAccessError(error)) return;
          console.error(`Presentation slide ${n} failed`, error);
          failedRef.current.add(n);
          rerender();
        });
    }
  }, [session, slides, current, token, handleAccessError]);

  const currentUrl = current ? cacheRef.current.get(current.n) : undefined;
  const currentFailed = current ? failedRef.current.has(current.n) : false;

  // Skeleton only when a slide takes longer than 300ms.
  useEffect(() => {
    if (!current || currentUrl) return;
    const n = current.n;
    const timer = window.setTimeout(() => setSkeletonFor(n), SKELETON_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [current, currentUrl]);

  const last = total - 1;
  const go = useCallback(
    (target: number) => setIndex(Math.max(0, Math.min(target, Math.max(0, last)))),
    [last],
  );

  useEffect(() => {
    if (phase !== 'viewing' || total === 0) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select')) return;
      if (event.key === 'ArrowRight') go(index + 1);
      else if (event.key === 'ArrowLeft') go(index - 1);
      else if (event.key === 'Home') go(0);
      else if (event.key === 'End') go(last);
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, total, index, last, go]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === 'checking') return;
    setPhase('checking');
    setNotice(null);
    try {
      const unlocked = await unlockPresentation(token, password);
      sessionStorage.setItem(storageKey, JSON.stringify(unlocked));
      setPassword('');
      setIndex(0);
      setSession(unlocked);
      setPhase('viewing');
    } catch (error) {
      const status = error instanceof PresentationError ? error.status : 0;
      if (status === 404) {
        setPhase('unavailable');
        return;
      }
      if (status === 429) {
        setNotice(copy.locked);
        setPhase('locked-out');
      } else {
        if (status !== 401) console.error('Presentation unlock failed', error);
        setNotice(status === 401 ? copy.wrongPassword : copy.loadFailed);
        setPhase('ask');
      }
      requestAnimationFrame(() => passwordRef.current?.focus());
    }
  }

  async function downloadPdf() {
    if (!session || pdfPending) return;
    setPdfPending(true);
    try {
      const blob = await fetchPresentationPdf(token, session.access);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = `${session.title || copy.title}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (error) {
      if (!handleAccessError(error)) console.error('Presentation PDF failed', error);
    } finally {
      setPdfPending(false);
    }
  }

  // When the pressed button disappears (first/last slide), keep focus on the other one.
  function step(delta: 1 | -1) {
    const target = Math.max(0, Math.min(index + delta, last));
    go(target);
    const other =
      target === last && delta === 1 ? '.presentation-prev' : target === 0 && delta === -1 ? '.presentation-next' : null;
    if (other) requestAnimationFrame(() => navRef.current?.querySelector<HTMLElement>(other)?.focus());
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    swipeRef.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    go(dx < 0 ? index + 1 : index - 1);
  }

  if (phase === 'unavailable') {
    return (
      <main className="login-page presentation-gate">
        <div className="login-stage">
          <div className="login-card">
            <p className="presentation-gate-message">{copy.notAvailable}</p>
          </div>
        </div>
      </main>
    );
  }

  if (phase !== 'viewing' || !session) {
    const checking = phase === 'checking';
    const wrong = notice === copy.wrongPassword;
    return (
      <main className="login-page presentation-gate">
        <div className="login-stage">
          <form className="login-card" onSubmit={submit}>
            <h1>{copy.enterPassword}</h1>
            {/* The error sits in the field, so this region announces it. */}
            <div aria-live="assertive">
              <Field
                ref={passwordRef}
                label={copy.password}
                error={wrong ? copy.wrongPassword : undefined}
                type="password"
                name="password"
                autoComplete="off"
                required
                autoFocus
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (wrong) setNotice(null);
                }}
              />
            </div>
            {notice && !wrong ? <Notice tone="danger" title={notice} /> : null}
            <Button variant="primary" type="submit" busy={checking}>
              {copy.open}
            </Button>
          </form>
        </div>
      </main>
    );
  }

  const showSkeleton = Boolean(current && !currentUrl && !currentFailed && skeletonFor === current.n);
  const position = current ? slides!.indexOf(current) : 0;

  return (
    <div className="arc-frame presentation-page">
      <main className="arc-work-area presentation-view">
        <header className="presentation-header">
          <h1>{session.title}</h1>
          {total > 0 ? (
            <p className="presentation-counter" aria-live="polite">
              <Badge aria-hidden="true">
                {position + 1} / {total}
              </Badge>
              <span className="sr-only">{copy.slideOf(position + 1, total)}</span>
            </p>
          ) : null}
        </header>

        <div
          className="presentation-stage"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            swipeRef.current = null;
          }}
        >
          {current ? (
            <div
              className="presentation-frame"
              aria-busy={!currentUrl && !currentFailed}
              style={{
                aspectRatio: `${current.w} / ${current.h}`,
                ['--presentation-ratio' as string]: String(current.w / current.h),
              }}
            >
              {currentUrl ? (
                <img
                  key={current.n}
                  className="presentation-image"
                  src={currentUrl}
                  alt={current.caption || copy.slideOf(position + 1, total)}
                  draggable={false}
                />
              ) : currentFailed ? (
                <Notice tone="danger" title={copy.loadFailed} />
              ) : showSkeleton ? (
                <div className="presentation-skeleton" />
              ) : null}
            </div>
          ) : listFailed ? (
            <Notice tone="danger" title={copy.loadFailed} />
          ) : null}
          {current?.caption ? <p className="presentation-caption">{current.caption}</p> : null}
        </div>

        <nav ref={navRef} className="presentation-actions" aria-label={copy.title}>
          {position > 0 ? (
            <Button className="presentation-prev" onClick={() => step(-1)}>
              {copy.previous}
            </Button>
          ) : (
            <span />
          )}
          {session.allow_pdf ? (
            <Button
              variant="quiet"
              className="presentation-pdf"
              busy={pdfPending}
              onClick={() => void downloadPdf()}
            >
              {copy.downloadPdf}
            </Button>
          ) : null}
          {total > 0 && position < last ? (
            <Button variant="primary" className="presentation-next" onClick={() => step(1)}>
              {copy.next}
            </Button>
          ) : (
            <span />
          )}
        </nav>

        <footer className="presentation-footer">Arc Todo</footer>
      </main>
    </div>
  );
}
