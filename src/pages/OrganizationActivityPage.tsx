import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Button, EmptyState, Notice, Select } from 'arc-frontend/react';
import { fetchOrganizationActivity } from '../lib/api/activity';
import { PageFiltersToolbar } from '../components/PageFiltersToolbar';
import {
  entityAccentStyle,
  useWorkspaceAccent,
} from '../components/WorkspaceChrome';
import { useWorkspace } from '../context/WorkspaceContext';
import { useDocumentChrome } from '../hooks/useDocumentChrome';
import type { UserActivityEntry } from '../types/activity';

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

export function OrganizationActivityPage() {
  useDocumentChrome('Activity');
  const { orgId } = useParams();
  const { currentOrganization } = useWorkspace();
  const { color } = useWorkspaceAccent();
  const [activity, setActivity] = useState<UserActivityEntry[]>([]);
  const [filterUserId, setFilterUserId] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const memberOptions = useMemo(() => {
    const actors = new Map<string, string>();
    for (const entry of activity) {
      actors.set(entry.actorUserId, entry.actorUsername);
    }
    return [
      { value: '', label: 'All users' },
      ...[...actors.entries()].map(([userId, username]) => ({
        value: userId,
        label: username,
      })),
    ];
  }, [activity]);

  const loadActivity = useCallback(async () => {
    if (!orgId) return;

    setLoading(true);
    setError(null);
    try {
      const entries = await fetchOrganizationActivity(orgId, {
        userId: filterUserId || undefined,
        limit: 100,
      });
      setActivity(entries);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'activity' }));
    } finally {
      setLoading(false);
    }
  }, [orgId, filterUserId]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity]);

  if (!orgId) {
    return <Navigate to="/organizations" replace />;
  }

  const activeFilterCount = filterUserId ? 1 : 0;
  const emptyCatalog = !filterUserId && activity.length === 0;
  const filterMiss = Boolean(filterUserId) && activity.length === 0;

  const filterControls = (
    <Select
      className="board-filter-field"
      label="Filter by user"
      value={filterUserId}
      onSelect={setFilterUserId}
      options={memberOptions}
    />
  );

  return (
    <div className="page-shell" style={entityAccentStyle(color)}>
      <header className="page-header">
        <h1>{currentOrganization?.name ?? 'Organization'} activity</h1>
        <div className="page-links">
          <Link to={`/organizations/${orgId}`} className="text-link">
            Back to projects
          </Link>
        </div>
      </header>

      <PageFiltersToolbar
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        activeFilterCount={activeFilterCount}
        panel={filterControls}
        mobileOverlayOpen={mobileFiltersOpen}
        onMobileOverlayOpenChange={setMobileFiltersOpen}
        showToggleOnMobile
      />

      {loading && (
        <p className="status-message" role="status">
          Loading activity...
        </p>
      )}
      {error && <Notice tone="danger" title={error} />}

      {!loading && !error && emptyCatalog && (
        <EmptyState
          icon="organizations"
          title="No activity recorded yet."
        />
      )}

      {!loading && !error && filterMiss && (
        <EmptyState
          role="status"
          title="No activity matches this user."
          action={
            <Button
              onClick={() => setFilterUserId('')}
            >
              Clear filters
            </Button>
          }
        />
      )}

      {!loading && !error && activity.length > 0 && (
        <ul className="task-history-list">
          {activity.map((entry) => (
            <li key={entry.id} className="task-history-item">
              <div className="task-history-item-header">
                <strong>{entry.actorUsername}</strong>
                <time dateTime={entry.createdAt}>
                  {formatTimestamp(entry.createdAt)}
                </time>
              </div>
              <p>{entry.summary}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
