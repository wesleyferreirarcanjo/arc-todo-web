import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ConfirmDialog, Field, Notice, Segmented, Switch, Toast } from 'arc-frontend/react';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import {
  deleteTestLogin,
  fetchProjectQaInfo,
  readTestLogin,
  saveTestLogin,
  updateProjectQaInfo,
} from '../lib/api/qaInfo';
import { PasswordInput } from './PasswordInput';
import {
  loginMatches,
  planLogins,
  profileToDrafts,
  rowEnvironment,
} from '../lib/qaInfo/drafts';
import {
  emptyEnvironmentDraft,
  emptyFakeDraft,
  emptyUserDraft,
  validateQaDraft,
  type QaEnvironmentDraft,
  type QaFakeDraft,
  type QaUserDraft,
} from '../lib/qaInfo/validate';
import type { ProjectQaInfo, QaLogin } from '../types/qaInfo';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

let draftKey = 0;
function nextKey(): string {
  draftKey += 1;
  return `qa-${draftKey}`;
}

const KIND_OPTIONS = [
  { value: 'test', label: 'Test' },
  { value: 'live', label: 'Live' },
];

type RemoveKind = 'environment' | 'user' | 'fake';
type RemoveTarget = { kind: RemoveKind; key: string };

function removeCopy(kind: RemoveKind): {
  title: string;
  description: string;
  toast: string;
} {
  const noun = { environment: 'address', user: 'user', fake: 'fake service' }[kind];
  const toast = { environment: 'Address removed', user: 'User removed', fake: 'Service removed' }[kind];
  return {
    title: `Remove ${noun}`,
    description: `Remove this ${noun}? This cannot be undone.`,
    toast,
  };
}

type ProjectQaInfoFormProps = {
  organizationId: string;
  projectId: string;
  compact?: boolean;
  showLede?: boolean;
  onEnvironments?: (profile?: Pick<ProjectQaInfo, 'projectId' | 'environments'>) => void;
};

export function ProjectQaInfoForm({
  organizationId,
  projectId,
  compact = false,
  showLede = true,
  onEnvironments,
}: ProjectQaInfoFormProps) {
  const formId = useId();
  const [environments, setEnvironments] = useState<QaEnvironmentDraft[]>([]);
  const [users, setUsers] = useState<QaUserDraft[]>([]);
  const [fakes, setFakes] = useState<QaFakeDraft[]>([]);
  const [logins, setLogins] = useState<QaLogin[]>([]);
  const reading = useRef(new Set<string>());
  const errorRef = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState('');
  const [liveErrors, setLiveErrors] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saved, setSaved] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null);
  // Standalone page sections sit under the page h1; the compact form lives
  // inside the task modal whose title is already an h2.
  const SectionHeading = compact ? 'h3' : 'h2';
  const removeCopyForTarget = removeTarget
    ? removeCopy(removeTarget.kind)
    : { title: 'Remove', description: '', toast: '' };

  function patchUser(key: string, patch: Partial<QaUserDraft>) {
    setUsers((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function patchEnvironment(key: string, patch: Partial<QaEnvironmentDraft>) {
    setEnvironments((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function patchFake(key: string, patch: Partial<QaFakeDraft>) {
    setFakes((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function applyProfile(profile: ProjectQaInfo) {
    const draft = profileToDrafts(profile, nextKey);
    onEnvironments?.({ projectId: profile.projectId, environments: profile.environments });
    setEnvironments(draft.environments);
    setUsers(draft.users);
    setFakes(draft.fakes);
    setLogins(profile.logins ?? []);
    setNotes(draft.notes);
    setLiveErrors(profile.liveErrors === true);
  }

  async function showPassword(row: QaUserDraft) {
    const loginId = row.login?.id;
    if (!loginId || row.password || row.shown !== null || reading.current.has(loginId)) return;
    reading.current.add(loginId);
    setError(null);
    try {
      const { password } = await readTestLogin(organizationId, projectId, loginId);
      patchUser(row.key, { shown: password });
    } catch (err: unknown) {
      setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'the password' }));
    } finally {
      reading.current.delete(loginId);
    }
  }

  function commitRemove(target: RemoveTarget) {
    if (target.kind === 'fake') {
      setFakes((prev) => prev.filter((row) => row.key !== target.key));
    } else if (target.kind === 'environment') {
      setEnvironments((prev) => prev.filter((row) => row.key !== target.key));
    } else {
      setUsers((prev) => prev.filter((row) => row.key !== target.key));
    }
  }

  const deferredRemove = useDeferredDelete(() => {
    if (removeTarget) commitRemove(removeTarget);
    setRemoveTarget(null);
  });

  function requestRemove(target: RemoveTarget) {
    setRemoveTarget(target);
    deferredRemove.requestDelete();
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLoadError(null);
    setSaved(false);
    onEnvironments?.();
    void fetchProjectQaInfo(organizationId, projectId)
      .then((profile) => {
        if (cancelled) return;
        applyProfile(profile);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(userMessage(err, WEB_ERROR.LOAD, { thing: 'QA info' }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [organizationId, projectId, onEnvironments, attempt]);

  // The form is long: Save and "Show" sit far below the message.
  useEffect(() => {
    errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);

  async function handleSave() {
    const plan = planLogins(users, environments, logins);
    const validationError =
      validateQaDraft({ environments, users, fakes }) ??
      (typeof plan === 'string' ? plan : null);
    if (validationError || typeof plan === 'string') {
      setError(validationError);
      setSaved(false);
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      // Addresses first: the API checks a login against the saved kind.
      const savedProfile = await updateProjectQaInfo(organizationId, projectId, {
        environments: environments
          .map((item) => ({
            name: item.name.trim(),
            url: item.url.trim(),
            notes: item.notes.trim() || undefined,
            kind: item.kind,
            // Sent even when empty: leaving it out keeps the saved one.
            observerApp: item.observerApp.trim(),
          }))
          .filter((item) => item.name || item.url || item.notes),
        users: users
          .map((item) => ({
            label: item.label.trim(),
            email: item.email.trim() || undefined,
            howToSignIn: item.howToSignIn.trim() || undefined,
            notes: item.notes.trim() || undefined,
          }))
          .filter(
            (item) => item.label || item.email || item.howToSignIn || item.notes,
          ),
        fakes: fakes
          .map((item) => ({
            service: item.service.trim(),
            url: item.url.trim(),
            covers: item.covers.trim(),
            resetUrl: item.resetUrl.trim() || undefined,
          }))
          .filter((item) => item.service),
        notes: notes.trim() ? notes.trim() : null,
        liveErrors,
      });
      try {
        for (const login of plan.saves) {
          await saveTestLogin(organizationId, projectId, login);
        }
        // The API already drops logins of addresses saved as live.
        const left = savedProfile.logins?.map((login) => login.id);
        for (const loginId of plan.deletes.filter((id) => !left || left.includes(id))) {
          await deleteTestLogin(organizationId, projectId, loginId);
        }
      } catch (err: unknown) {
        setError(`The rest was saved. ${userMessage(err, WEB_ERROR.SAVE, { thing: 'the password' })}`);
        return;
      }
      applyProfile(await fetchProjectQaInfo(organizationId, projectId));
      setSaved(true);
    } catch (err: unknown) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'QA info' }));
    } finally {
      setSaving(false);
    }
  }

  // No form without the saved data: saving a blank one would erase it.
  if (loadError) {
    return (
      <div className={`qa-info-form${compact ? ' is-compact' : ''}`}>
        <Notice
          tone="danger"
          title={loadError}
          actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>}
        />
      </div>
    );
  }

  return (
    <form
      className={`qa-info-form${compact ? ' is-compact' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
    >
      {compact && showLede && (
        <p className="qa-info-form-lede">
          Saved for this whole project, not only this task.{' '}
          <Link to={`/organizations/${organizationId}/projects/${projectId}/qa-info`}>
            Open full page
          </Link>
        </p>
      )}

      {loading && <p className="status-message">Loading QA info...</p>}
      {error && (
        <div ref={errorRef}>
          <Notice tone="danger" title={error} />
        </div>
      )}
      {saved && !error && (
        <p className="status-message" role="status">
          Saved.
        </p>
      )}

      <section className="qa-info-section" aria-labelledby={`${formId}-environments`}>
        <SectionHeading id={`${formId}-environments`}>Addresses</SectionHeading>
        {environments.map((item, index) => (
          <div className="qa-info-row" key={item.key}>
            <Field
              label="Name"
              value={item.name}
              onChange={(event) => patchEnvironment(item.key, { name: event.target.value })}
            />
            <Field
              label="Address"
              inputMode="url"
              autoComplete="url"
              value={item.url}
              onChange={(event) => patchEnvironment(item.key, { url: event.target.value })}
            />
            <Segmented
              label="Address type"
              options={KIND_OPTIONS}
              value={item.kind}
              onSelect={(value) =>
                patchEnvironment(item.key, { kind: value === 'test' ? 'test' : 'live' })
              }
            />
            <Field
              label="App name in Observer"
              autoComplete="off"
              value={item.observerApp}
              onChange={(event) => patchEnvironment(item.key, { observerApp: event.target.value })}
            />
            <Field
              label="Notes"
              value={item.notes}
              onChange={(event) => patchEnvironment(item.key, { notes: event.target.value })}
            />
            <div className="qa-info-row-actions">
              <Button
                variant="quiet-danger"
                onClick={() => requestRemove({ kind: 'environment', key: item.key })}
              >
                Remove
              </Button>
            </div>
            <span className="sr-only">Address {index + 1}</span>
          </div>
        ))}
        <div className="qa-info-section-actions">
          <Button
            onClick={() =>
              setEnvironments((prev) => [...prev, emptyEnvironmentDraft(nextKey())])
            }
          >
            Add address
          </Button>
        </div>
        <Switch
          label="Turn live errors into bugs"
          detail="Reads the addresses that have an app name."
          checked={liveErrors}
          onChange={(event) => setLiveErrors(event.target.checked)}
        />
      </section>

      <section className="qa-info-section" aria-labelledby={`${formId}-users`}>
        <SectionHeading id={`${formId}-users`}>Test users</SectionHeading>
        {users.map((item, index) => {
          const environment = rowEnvironment(item, environments);
          const saved = loginMatches(item, environment);
          // The address a saved login points at, when no address has that name now.
          const gone =
            item.login && !environments.some((option) => option.name.trim() === item.login?.environment)
              ? item.login.environment
              : null;
          // A renamed row no longer owns the password it showed.
          const password = item.password || (saved ? item.shown : '') || '';
          return (
            <div className="qa-info-row" key={item.key}>
              <Field
                label="Label"
                value={item.label}
                onChange={(event) => patchUser(item.key, { label: event.target.value })}
              />
              <Field
                label="User"
                autoComplete="off"
                value={item.email}
                onChange={(event) => patchUser(item.key, { email: event.target.value })}
              />
              {(environments.length > 1 || (gone && environments.length > 0)) && (
                <Field
                  as="select"
                  label="Signs in on"
                  value={environment?.key ?? ''}
                  onChange={(event) => patchUser(item.key, { envKey: event.target.value })}
                >
                  {gone && <option value="">{gone} (no address)</option>}
                  {environments.map((option, position) => (
                    <option key={option.key} value={option.key}>
                      {option.name.trim() || `Address ${position + 1}`}
                    </option>
                  ))}
                </Field>
              )}
              {environment?.kind === 'test' ? (
                <PasswordInput
                  label="Password"
                  autoComplete="new-password"
                  placeholder={saved ? '••••••••' : undefined}
                  hint={saved && !password ? 'Saved' : undefined}
                  value={password}
                  onShow={saved ? () => void showPassword(item) : undefined}
                  onChange={(event) =>
                    patchUser(item.key, {
                      password: event.target.value,
                      shown: null,
                      envKey: environment.key,
                    })
                  }
                />
              ) : (
                <p className="qa-info-no-password">
                  {item.login && !environment
                    ? `No address is named ${item.login.environment}. Remove this user to delete its password.`
                    : 'Only test addresses keep a password'}
                </p>
              )}
              <Field
                label="How to sign in"
                value={item.howToSignIn}
                onChange={(event) => patchUser(item.key, { howToSignIn: event.target.value })}
              />
              <Field
                label="Notes"
                value={item.notes}
                onChange={(event) => patchUser(item.key, { notes: event.target.value })}
              />
              <div className="qa-info-row-actions">
                <Button
                  variant="quiet-danger"
                  onClick={() => requestRemove({ kind: 'user', key: item.key })}
                >
                  Remove
                </Button>
              </div>
              <span className="sr-only">Test user {index + 1}</span>
            </div>
          );
        })}
        <div className="qa-info-section-actions">
          <Button
            onClick={() => setUsers((prev) => [...prev, emptyUserDraft(nextKey())])}
          >
            Add user
          </Button>
        </div>
      </section>

      <section className="qa-info-section" aria-labelledby={`${formId}-fakes`}>
        <SectionHeading id={`${formId}-fakes`}>Fake services</SectionHeading>
        {fakes.map((item, index) => (
          <div className="qa-info-row" key={item.key}>
            <Field
              label="Service"
              value={item.service}
              onChange={(event) => patchFake(item.key, { service: event.target.value })}
            />
            <Field
              label="Service address"
              inputMode="url"
              value={item.url}
              onChange={(event) => patchFake(item.key, { url: event.target.value })}
            />
            <Field
              label="What it covers"
              value={item.covers}
              onChange={(event) => patchFake(item.key, { covers: event.target.value })}
            />
            <Field
              label="Reset address"
              inputMode="url"
              value={item.resetUrl}
              onChange={(event) => patchFake(item.key, { resetUrl: event.target.value })}
            />
            <div className="qa-info-row-actions">
              <Button
                variant="quiet-danger"
                onClick={() => requestRemove({ kind: 'fake', key: item.key })}
              >
                Remove
              </Button>
            </div>
            <span className="sr-only">Fake service {index + 1}</span>
          </div>
        ))}
        <div className="qa-info-section-actions">
          <Button onClick={() => setFakes((prev) => [...prev, emptyFakeDraft(nextKey())])}>
            Add fake service
          </Button>
        </div>
      </section>

      <section className="qa-info-section" aria-labelledby={`${formId}-notes`}>
        <SectionHeading id={`${formId}-notes`}>Notes</SectionHeading>
        <Field
          label="Notes"
          hideLabel
          as="textarea"
          rows={compact ? 3 : 5}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </section>

      <div className="qa-info-form-actions">
        <Button type="submit" variant="primary" disabled={loading || saving}>
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>

      {deferredRemove.confirmOpen ? (
        <ConfirmDialog
          open
          title={removeCopyForTarget.title}
          description={removeCopyForTarget.description}
          confirmLabel="Remove"
          danger
          returnFocus={focusAfterDelete}
          onConfirm={deferredRemove.confirm}
          onCancel={() => {
            deferredRemove.cancel();
            setRemoveTarget(null);
          }}
        />
      ) : null}

      <Toast
        open={deferredRemove.toastOpen}
        message={removeCopyForTarget.toast}
        actionLabel="Undo"
        onAction={() => {
          deferredRemove.undo();
          setRemoveTarget(null);
        }}
        onDismiss={deferredRemove.dismiss}
      />
    </form>
  );
}
