import { Button } from 'arc-frontend/react';
const MASK = '••••••••';

interface Props {
  env: Record<string, string> | null;
  revealed: boolean;
  envEditing: boolean;
  envText: string;
  busy: string | null;
  onReveal: () => void;
  onStartEdit: () => void;
  onEnvTextChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

export function AppDetailEnvironment({
  env,
  revealed,
  envEditing,
  envText,
  busy,
  onReveal,
  onStartEdit,
  onEnvTextChange,
  onSave,
  onCancel,
}: Props) {
  return (
    <div>
      {!envEditing ? (
        <>
          {env === null ? (
            <p className="status-message">Loading environment...</p>
          ) : Object.keys(env).length === 0 ? (
            <p className="status-message">No environment variables.</p>
          ) : (
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th scope="col">Key</th>
                    <th scope="col">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(env).map(([key, value]) => (
                    <tr key={key}>
                      <th scope="row">{key}</th>
                      <td data-label="Value">{revealed ? value : MASK}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="hub-actions cloud-app-actions">
            {!revealed && env !== null && Object.keys(env).length > 0 ? (
              <Button
                disabled={busy !== null}
                onClick={onReveal}
              >
                Reveal values
              </Button>
            ) : null}
            <Button
              disabled={busy !== null}
              onClick={onStartEdit}
            >
              Edit
            </Button>
          </div>
          {revealed ? (
            <p className="status-message">
              Values are visible — this view was audited.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <label className="board-filter-field">
            KEY=value lines — replaces the whole environment
            <textarea
              value={envText}
              onChange={(event) => onEnvTextChange(event.target.value)}
              rows={8}
              autoComplete="off"
              spellCheck={false}
              placeholder={'DATABASE_URL=postgres://…\nSECRET=…'}
            />
          </label>
          <div className="hub-actions cloud-app-actions">
            <Button
              variant="primary"
              disabled={busy !== null}
              onClick={onSave}
            >
              Save environment
            </Button>
            <Button
              onClick={onCancel}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
