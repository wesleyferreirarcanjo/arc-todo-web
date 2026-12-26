import { Notice } from 'arc-frontend/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrowserExtensionDownload } from '../components/BrowserExtensionDownload';

function WindowsDownload() {
  const [version, setVersion] = useState<string | null>();
  useEffect(() => {
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10000);
    let mounted = true;
    void fetch('/arc-windows/version.json', {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: request.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Missing release');
      const body = await response.text();
      if (body.length > 4096) throw new Error('Invalid release');
      const release = JSON.parse(body);
      const { version, file, product, arch, size, sha256, releasedAt } = release;
      if (product !== 'Arc Windows' || arch !== 'x64' ||
          typeof version !== 'string' || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version) ||
          !version.split('.').every(n => String(Number(n)) === n && Number(n) <= 65535) ||
          file !== `arc-windows-${version}-setup.exe` ||
          !Number.isSafeInteger(size) || size <= 0 || size > 268435456 ||
          typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) ||
          typeof releasedAt !== 'string' || releasedAt.length !== 20 ||
          new Date(releasedAt).toISOString().replace('.000Z', 'Z') !== releasedAt) {
        throw new Error('Invalid release');
      }
      if (mounted) setVersion(version);
    }).catch(() => {
      if (mounted) setVersion(null);
    }).finally(() => clearTimeout(timeout));
    return () => {
      mounted = false;
      clearTimeout(timeout);
      request.abort();
    };
  }, []);

  return (
    <section className="extension-download" aria-labelledby="windows-heading"
      aria-live="polite" aria-busy={version === undefined}>
      <div className="extension-download-head">
        <h2 id="windows-heading">Arc Windows</h2>
        {version && <p className="extension-download-version">Version {version}</p>}
      </div>
      {version === undefined && <p className="extension-download-lede">Checking for updates…</p>}
      {version === null && (
        <Notice tone="danger" title="The Windows installer is unavailable. Try again later." />
      )}
      {version && <>
        <p className="extension-download-lede">
          Install once on Windows x64. For future updates, choose Check for updates from the tray.
        </p>
        <div className="extension-download-actions">
          <a className="arc-btn" href={`/arc-windows/arc-windows-${version}-setup.exe`} download>
            Download for Windows
          </a>
        </div>
      </>}
    </section>
  );
}

export function DownloadPage() {
  // ponytail: shared Layout cannot take tightPage per nested route without
  // splitting WorkspaceProvider; hoist #arc-654's is-tight-page onto
  // .content-area. Upgrade: Layout pathname / tightPage once that card lands.
  useEffect(() => {
    const area = document.querySelector('.content-area');
    if (!area) return;
    area.classList.add('is-tight-page');
    return () => area.classList.remove('is-tight-page');
  }, []);

  return (
    <div className="page-shell download-page is-tight-page">
      <header className="page-header">
        <h1>Download</h1>
        <p className="page-subtitle">
          Get the browser extension or install Arc Windows on your PC.
        </p>
      </header>
      <BrowserExtensionDownload />
      <WindowsDownload />
      <section
        className="extension-lab-entry"
        aria-labelledby="extension-lab-entry-heading"
      >
        <h2 id="extension-lab-entry-heading">Evidence lab</h2>
        <p className="extension-download-lede">
          A dedicated tab that throws console errors and failed requests so you
          can check that the extension attaches them as QA evidence.
        </p>
        <div className="extension-download-actions">
          <Link className="arc-btn" to="/download/extension-lab">
            Open evidence lab
          </Link>
        </div>
      </section>
    </div>
  );
}
