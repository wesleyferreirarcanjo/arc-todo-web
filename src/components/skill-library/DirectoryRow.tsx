import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getEntry, type LibraryEntry } from '../../lib/api/skillLibrary';
import { WEB_ERROR, userMessage } from '../../lib/errors/messages';

export function DirectoryRow({ entry, status }: { entry: LibraryEntry; status?: string }) {
  const { search } = useLocation();
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState('');
  const tool = entry.kind === 'tool';

  useEffect(() => {
    if (!open || !tool) return;
    const controller = new AbortController();
    const { signal } = controller;
    getEntry(entry.id, { scope: entry.scope, projectId: entry.projectId ?? undefined }, signal)
      .then(result => {
        if (!signal.aborted) setUsage(result.instructions || result.usage || 'No argument names published.');
      }).catch(err => {
        if (!signal.aborted) setUsage(userMessage(err, WEB_ERROR.LOAD, { thing: 'tool arguments' }));
      });
    return () => controller.abort();
  }, [open, tool, entry]);

  // The directory boards reserve a line for each 34 characters, including long plugin names.
  const lines = Math.ceil(entry.name.length / 34);
  return <li>
    <details onToggle={event => {
      setUsage('');
      setOpen(event.currentTarget.open);
    }}>
      <summary style={{ minHeight: (22 * lines + 2) / 16 + 'rem' }}>
        {entry.name.replace(/([_:.-])/g, '$1\u200b')}
      </summary>
      {open && <div className="skill-disclosure">
        <p>{entry.provider}{status && ' · ' + status}</p>
        {tool && <p role="status">{usage || 'Loading arguments…'}</p>}
        <p>Revision {entry.revision.slice(0, 12)}</p>
        <Link to={'/skill-library/' + encodeURIComponent(entry.id) + search}>Open {entry.kind}</Link>
      </div>}
    </details>
  </li>;
}
