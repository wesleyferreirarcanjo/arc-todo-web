import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, ConfirmDialog, Field, Notice } from 'arc-frontend/react';
import { getAppEnv, patchAppEnv } from '../../lib/api/cloud';
import { focusAfterDelete } from '../../lib/ui/focusAfterDelete';

const MASK = '••••••••';

function invalidValue(value: string) {
  return value === MASK || value === '••••' || /[\0\r\n]/.test(value);
}

function parseChanges(text: string, edits: Record<string, string | null>, unset: string[]) {
  // A valid key can be "__proto__". Keep the dictionary free of inherited names.
  const set: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(edits)) {
    if (value !== null) set[key] = value;
  }
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const where = 'Line ' + (index + 1) + '. ';
    const match = /^(?:export[ \t]+)?([A-Za-z_][A-Za-z_0-9]{0,255})[ \t]*=(.*)$/.exec(line);
    if (!match) return where + 'Use one KEY=value per line.';
    const key = match[1];
    if (key in set || unset.includes(key)) return where + 'This key already has a change.';
    let value = match[2].trim();
    const quote = value[0];
    if (quote === '"' || quote === "'") {
      if (value.indexOf(quote, 1) !== value.length - 1 || value.length < 2) {
        return where + 'Close the quote on the same line.';
      }
      value = value.slice(1, -1);
    } else if (/['"]$/.test(value)) {
      return where + 'Check the opening quote.';
    }
    if (invalidValue(value)) return where + 'Enter a single value without masking dots.';
    set[key] = value;
  }
  return set;
}

export function AppDetailEnvironment({ appId }: { appId: string }) {
  const [snapshot, setSnapshot] = useState<{ keys: string[]; revision: string } | null>(null);
  const [revealed, setRevealed] = useState<Record<string, string> | null>(null);
  const [editing, setEditing] = useState(false);
  const [edits, setEdits] = useState<Record<string, string | null>>({});
  const [unset, setUnset] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (reveal = false) => {
    const ticket = ++request.current;
    setBusy(true);
    setError('');
    setRevealed(null);
    try {
      const { env, revision } = await (reveal ? getAppEnv(appId, true) : getAppEnv(appId));
      if (ticket !== request.current) return;
      if (!revision) throw new Error('Missing environment revision');
      const keys = Object.keys(env);
      setSnapshot({ keys, revision });
      setUnset((current) => current.filter((key) => keys.includes(key)));
      setRevealed(reveal ? env : null);
      setConflict(false);
    } catch {
      if (ticket === request.current) setError('Could not read the environment. Try again.');
    } finally {
      if (ticket === request.current) setBusy(false);
    }
  }, [appId]);

  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [load]);

  const keys = snapshot?.keys ?? [];
  const rows = [...new Set([...keys, ...Object.keys(edits)])];
  const changes = parseChanges(text, edits, unset);
  const changed = typeof changes === 'string' ? [] : Object.keys(changes);
  const added = changed.filter((key) => !keys.includes(key));
  const updated = changed.filter((key) => keys.includes(key));
  const invalid = typeof changes === 'string' ? changes : Object.values(changes).some(invalidValue)
    ? 'Enter a single value without masking dots.' : '';
  const disabled = busy || conflict || !!invalid || !snapshot || !(changed.length || unset.length);

  function edit() {
    setEditing(true);
    setRevealed(null);
    setSaved('');
    if (!conflict) setError('');
  }

  function reset() {
    setEditing(false);
    setEdits({});
    setUnset([]);
    setText('');
    setRevealed(null);
    if (!conflict) setError('');
  }

  function undo(key: string) {
    const next = { ...edits };
    delete next[key];
    setEdits(next);
    setUnset(unset.filter((name) => name !== key));
  }

  async function save() {
    if (disabled || !snapshot || typeof changes === 'string') return;
    const ticket = ++request.current;
    setBusy(true);
    setError('');
    try {
      const result = await patchAppEnv(appId, { revision: snapshot.revision, set: changes, unset });
      if (ticket !== request.current) return;
      setSnapshot(result);
      setSaved('Saved ' + [...changed, ...unset].join(', ') + '. Changes apply on the next deploy.');
      reset();
    } catch (err) {
      if (ticket !== request.current) return;
      const stale = (err as { status?: number })?.status === 409;
      setConflict(stale);
      setError(stale ? 'The environment changed. Reload and review your edits.' : 'Could not save the environment. Check your edits and try again.');
    } finally {
      if (ticket === request.current) {
        setBusy(false);
        setConfirming(false);
      }
    }
  }

  return (
    <div className="cloud-app-section cloud-environment" aria-busy={busy}>
      {error && <Notice tone="danger" title={error} />}
      {(conflict || (!snapshot && error)) && (
        <Button disabled={busy} onClick={() => void load()}>{conflict ? 'Reload and review' : 'Retry'}</Button>
      )}
      {saved && <p role="status" className="status-message">{saved}</p>}
      {!snapshot ? (
        busy && <p className="status-message">Loading environment…</p>
      ) : (
        <>
          {rows.length > 0 ? (
            <div className="analytics-table-wrap">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th scope="col">Key</th>
                    <th scope="col">Value</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((key) => {
                    const changing = Object.prototype.hasOwnProperty.call(edits, key);
                    const removing = unset.includes(key);
                    return (
                      <tr key={key}>
                        <th scope="row">{key}</th>
                        <td data-label="Value">
                          {changing ? (
                            <Field
                              type="password"
                              label={'New value for ' + key}
                              value={edits[key] ?? ''}
                              autoComplete="new-password"
                              disabled={busy}
                              onChange={(event) => setEdits({ ...edits, [key]: event.target.value })}
                            />
                          ) : removing ? 'Pending removal' : revealed ? revealed[key] : MASK}
                        </td>
                        <td data-label="Actions">
                          <div className="cloud-app-actions">
                            {changing || removing ? (
                              <Button disabled={busy} aria-label={'Undo ' + key} onClick={() => undo(key)}>Undo</Button>
                            ) : (
                              <>
                                <Button disabled={busy || conflict} aria-label={'Change ' + key} onClick={() => {
                                  edit();
                                  setEdits({ ...edits, [key]: null });
                                }}>Change</Button>
                                <Button disabled={busy || conflict} aria-label={'Remove ' + key} onClick={() => {
                                  edit();
                                  setUnset([...unset, key]);
                                }}>Remove</Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="status-message">No environment variables.</p>}
          {editing ? (
            <div className="cloud-app-section cloud-env-draft">
              <Field
                label="Paste variables"
                as="textarea"
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={5}
                disabled={busy}
                autoComplete="off"
                spellCheck={false}
                placeholder={'KEY=value\nOTHER_KEY=value'}
                error={invalid || undefined}
              />
              <div role="status">
                {added.length > 0 && <div>Add {added.join(', ')}</div>}
                {updated.length > 0 && <div>Update {updated.join(', ')}</div>}
                {unset.length > 0 && <div>Remove {unset.join(', ')}</div>}
              </div>
              <div className="hub-actions cloud-app-actions">
                <Button variant="primary" disabled={disabled} onClick={() => unset.length ? setConfirming(true) : void save()}>
                  Save environment
                </Button>
                <Button disabled={busy} onClick={reset}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="hub-actions cloud-app-actions">
                {keys.length > 0 && (
                  <Button disabled={busy || conflict} onClick={() => revealed ? setRevealed(null) : void load(true)}>
                    {revealed ? 'Hide values' : 'Reveal values'}
                  </Button>
                )}
                <Button disabled={busy || conflict} onClick={edit}>Edit</Button>
              </div>
              {revealed && <p className="status-message">Values are visible. This view was audited.</p>}
            </>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirming}
        title="Remove variables"
        description={'Remove ' + unset.join(', ') + ' and save all reviewed changes? You can’t undo this action.'}
        confirmLabel="Remove variables"
        danger
        busy={busy}
        returnFocus={focusAfterDelete}
        onConfirm={() => void save()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
