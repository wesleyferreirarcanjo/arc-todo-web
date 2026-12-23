import { useEffect, useId, useState } from 'react';
import type { Box } from '../../lib/design/diagnostics';
import { Button, ListRow, Notice, Skeleton } from 'arc-frontend/react';
import { Fold } from './Fold';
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
    <Fold text="Checks" meta={status === 'ready' ? String(total) : undefined} onToggle={setOpen}>
      <div className="design-stack" aria-busy={status === 'loading'} aria-live="polite">
        {status === 'loading' && <Skeleton className="design-checks-skeleton" height="36px" />}
        {status === 'error' && <>
          <Notice tone="danger" title="Could not run the checks. Try again." />
          <Button size="sm" className="design-start" onClick={run}>Try again</Button>
        </>}
        {status === 'ready' && total === 0 && <p className="design-hint">No layout problems found.</p>}
        {status === 'ready' && groups.map((group, i) => (
          <div key={group.boardId}>
            <p className="design-checks-board" id={`${ids}-${i}`}>
              {group.boardName} <span>{group.findings.reduce((n, f) => n + f.count, 0)}</span>
            </p>
            <ul className="design-page-list" aria-labelledby={`${ids}-${i}`}>
              {group.findings.map((finding) => (
                <li key={`${finding.code}:${finding.severity}`}>
                  <ListRow title={finding.message} inset="sm" meta={finding.count > 1 ? String(finding.count) : undefined}
                    onClick={() => onPick(group.boardId, { ...finding.region, x: group.x + finding.region.x, y: group.y + finding.region.y })} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Fold>
  );
}
