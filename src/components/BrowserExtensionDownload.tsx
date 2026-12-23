import { useEffect, useState } from 'react';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { ErrorAlert } from './ErrorAlert';
import { Icon } from 'arc-frontend/react';

const VERSION_HREF = '/extension/version.json';
const CHROMIUM_HREF = '/extension/chromium.zip';
const FIREFOX_HREF = '/extension/firefox.zip';
const FIREFOX_NOTE =
  'In Firefox, open about:debugging, select This Firefox, then Load Temporary Add-on, and choose the file. The extension is removed when Firefox closes until a signed version exists.';

export function BrowserExtensionDownload() {
  const [version, setVersion] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(VERSION_HREF)
      .then((response) => {
        if (!response.ok) {
          throw Object.assign(new Error('Not Found'), { status: response.status });
        }
        return response.json();
      })
      .then((payload: { version?: unknown }) => {
        if (cancelled) return;
        const next = typeof payload?.version === 'string' ? payload.version.trim() : '';
        setVersion(next || null);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setVersion(null);
        setLoadError(
          userMessage(err, WEB_ERROR.LOAD, { thing: 'the extension version' }),
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="extension-download" aria-labelledby="extension-download-heading">
      <div className="extension-download-head">
        <h2 id="extension-download-heading">Browser extension</h2>
        {version ? <p className="extension-download-version">Version {version}</p> : null}
      </div>
      {loadError ? (
        <ErrorAlert code={WEB_ERROR.LOAD}>{loadError}</ErrorAlert>
      ) : null}
      <p className="extension-download-lede">
        Unzip the Chrome/Edge package once, then load the folder at chrome://extensions
        (or edge://extensions): Developer mode → Load unpacked. Later versions: open the
        side panel and use Update (pick that unzipped folder the first time).
      </p>
      <div className="extension-download-actions">
        <a data-variant="primary" className="arc-btn" href={CHROMIUM_HREF} download>
          <Icon name="install" />
          Download for Chrome/Edge
        </a>
        <a className="arc-btn" href={FIREFOX_HREF} download>
          <Icon name="install" />
          Download for Firefox
        </a>
      </div>
      <p className="extension-download-firefox">{FIREFOX_NOTE}</p>
    </section>
  );
}
