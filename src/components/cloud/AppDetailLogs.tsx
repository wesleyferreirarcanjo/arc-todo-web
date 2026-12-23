import { Button, Select } from 'arc-frontend/react';

interface Props {
  tail: number;
  appLogLines: string[] | null;
  loading: boolean;
  onTailChange: (value: number) => void;
  onRefresh: () => void;
}

export function AppDetailLogs({
  tail,
  appLogLines,
  loading,
  onTailChange,
  onRefresh,
}: Props) {
  return (
    <div className="cloud-app-section">
      <div className="cloud-log-actions">
        <Select
          className="cloud-log-tail"
          label="Tail"
          value={String(tail)}
          onSelect={(value) => onTailChange(Number(value))}
          options={[
            { value: '100', label: '100' },
            { value: '200', label: '200' },
            { value: '500', label: '500' },
          ]}
        />
        <Button
          disabled={loading}
          onClick={onRefresh}
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      {appLogLines === null ? (
        <p className="status-message">Loading container logs...</p>
      ) : appLogLines.length === 0 ? (
        <p className="status-message">No log output.</p>
      ) : (
        <pre className="cloud-log-view" aria-label="Container logs">
          {appLogLines.join('\n')}
        </pre>
      )}
    </div>
  );
}
