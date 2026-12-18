import { useEffect, useId, useState } from 'react';
import type { Box } from '../../lib/design/diagnostics';
import { Button } from '../Button';
import type { DesignChecks } from './useDesignChecks';

/**
 * Automatic layout findings, grouped by board. Collapsed by default; opening it runs the checks once.
 * `onPick` gets the finding's region in page coordinates.
 */
export function ChecksList({ checks, onPick }: { checks: DesignChecks; onPick: (boardId: string, region: Box) => void }) {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const { status, groups, total, run } = checks;

  useEffect(() => {
    if (open && status === 'idle') run();
  }, [open, status, run]);

  return (
    <details className="review-tray-more design-checks" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        Checks{status === 'ready' && <span className="design-checks-count">{total}</span>}
      </summary>
      <div className="design-checks-body" aria-busy={status === 'loading'} aria-live="polite">
        {status === 'loading' && <div className="design-checks-skeleton" aria-hidden="true" />}
        {status === 'error' && (
          <>
            <p className="design-panel-error" role="alert">Could not run the checks. Try again.</p>
            <Button size="sm" variant="secondary" onClick={run}>Try again</Button>
          </>
        )}
        {status === 'ready' && total === 0 && <p className="design-hint">No layout problems found.</p>}
        {status === 'ready' && groups.map((group, i) => (
          <div key={group.boardId} className="design-checks-group">
            <p className="design-checks-board" id={`${ids}-${i}`}>
              {group.boardName}
              <span className="design-checks-count">{group.findings.reduce((n, f) => n + f.count, 0)}</span>
            </p>
            <ul aria-labelledby={`${ids}-${i}`}>
              {group.findings.map((finding) => (
                <li key={`${finding.code}:${finding.severity}`}>
                  <button type="button" className="design-checks-finding" onClick={() => onPick(group.boardId, { ...finding.region, x: group.x + finding.region.x, y: group.y + finding.region.y })}>
                    {finding.message}
                    {finding.count > 1 && <span className="design-checks-count">{finding.count}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
