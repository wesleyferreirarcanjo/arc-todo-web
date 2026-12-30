import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ConfirmDialog, Field, Notice, Toast } from 'arc-frontend/react';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { fetchProjectQaInfo, updateProjectQaInfo } from '../lib/api/qaInfo';
import {
  emptyEnvironmentDraft,
  emptyUserDraft,
  validateQaDraft,
  type QaEnvironmentDraft,
  type QaUserDraft,
} from '../lib/qaInfo/validate';
import type { ProjectQaInfo } from '../types/qaInfo';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

let draftKey = 0;
function nextKey(): string {
  draftKey += 1;
  return `qa-${draftKey}`;
}

type RemoveKind = 'environment' | 'user';
type RemoveTarget = { kind: RemoveKind; key: string };

function removeCopy(kind: RemoveKind): {
  title: string;
  description: string;
  toast: string;
} {
  if (kind === 'environment') {
    return {
      title: 'Remove environment',
      description: 'Remove this environment? This cannot be undone.',
      toast: 'Environment removed',
    };
  }
  return {
    title: 'Remove user',
    description: 'Remove this user? This cannot be undone.',
    toast: 'User removed',
  };
}

function profileToDrafts(profile: ProjectQaInfo): {
  environments: QaEnvironmentDraft[];
  users: QaUserDraft[];
  notes: string;
} {
  return {
    environments: profile.environments.map((item) => ({
      key: nextKey(),
      name: item.name,
      url: item.url,
      notes: item.notes ?? '',
    })),
    users: profile.users.map((item) => ({
      key: nextKey(),
      label: item.label,
      email: item.email ?? '',
      howToSignIn: item.howToSignIn ?? '',
      notes: item.notes ?? '',
    })),
    notes: profile.notes ?? '',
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
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTarget | null>(null);
  // Standalone page sections sit under the page h1; the compact form lives
  // inside the task modal whose title is already an h2.
  const SectionHeading = compact ? 'h3' : 'h2';
  const removeCopyForTarget = removeTarget
    ? removeCopy(removeTarget.kind)
    : { title: 'Remove', description: '', toast: '' };

  function commitRemove(target: RemoveTarget) {
    if (target.kind === 'environment') {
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
    setSaved(false);
    onEnvironments?.();
    void fetchProjectQaInfo(organizationId, projectId)
      .then((profile) => {
        if (cancelled) return;
        const draft = profileToDrafts(profile);
        onEnvironments?.({ projectId: profile.projectId, environments: profile.environments });
        setEnvironments(draft.environments);
        setUsers(draft.users);
        setNotes(draft.notes);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'QA info' }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [organizationId, projectId, onEnvironments]);

  async function handleSave() {
    const validationError = validateQaDraft({ environments, users });
    if (validationError) {
      setError(validationError);
      setSaved(false);
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const savedProfile = await updateProjectQaInfo(organizationId, projectId, {
        environments: environments
          .map((item) => ({
            name: item.name.trim(),
            url: item.url.trim(),
            notes: item.notes.trim() || undefined,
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
        notes: notes.trim() ? notes.trim() : null,
      });
      const draft = profileToDrafts(savedProfile);
      onEnvironments?.({ projectId: savedProfile.projectId, environments: savedProfile.environments });
      setEnvironments(draft.environments);
      setUsers(draft.users);
      setNotes(draft.notes);
      setSaved(true);
    } catch (err: unknown) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'QA info' }));
    } finally {
      setSaving(false);
    }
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
      {error && <Notice tone="danger" title={error} />}
      {saved && !error && (
        <p className="status-message" role="status">
          Saved.
        </p>
      )}

      <section className="qa-info-section" aria-labelledby={`${formId}-environments`}>
        <SectionHeading id={`${formId}-environments`}>Environments</SectionHeading>
        {environments.map((item, index) => (
          <div className="qa-info-row" key={item.key}>
            <Field
              label="Name"
              value={item.name}
              onChange={(event) =>
                setEnvironments((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, name: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <Field
              label="URL"
              inputMode="url"
              autoComplete="url"
              value={item.url}
              onChange={(event) =>
                setEnvironments((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, url: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <Field
              label="Notes"
              value={item.notes}
              onChange={(event) =>
                setEnvironments((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, notes: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <div className="qa-info-row-actions">
              <Button
                variant="quiet-danger"
                onClick={() =>
                  requestRemove({ kind: 'environment', key: item.key })
                }
              >
                Remove
              </Button>
            </div>
            <span className="sr-only">Environment {index + 1}</span>
          </div>
        ))}
        <div className="qa-info-section-actions">
          <Button
            onClick={() =>
              setEnvironments((prev) => [...prev, emptyEnvironmentDraft(nextKey())])
            }
          >
            Add environment
          </Button>
        </div>
      </section>

      <section className="qa-info-section" aria-labelledby={`${formId}-users`}>
        <SectionHeading id={`${formId}-users`}>Test users</SectionHeading>
        {users.map((item, index) => (
          <div className="qa-info-row" key={item.key}>
            <Field
              label="Label"
              value={item.label}
              onChange={(event) =>
                setUsers((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, label: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <Field
              label="Email"
              type="email"
              value={item.email}
              onChange={(event) =>
                setUsers((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, email: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <Field
              label="How to sign in"
              value={item.howToSignIn}
              onChange={(event) =>
                setUsers((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, howToSignIn: event.target.value }
                      : row,
                  ),
                )
              }
            />
            <Field
              label="Notes"
              value={item.notes}
              onChange={(event) =>
                setUsers((prev) =>
                  prev.map((row) =>
                    row.key === item.key
                      ? { ...row, notes: event.target.value }
                      : row,
                  ),
                )
              }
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
        ))}
        <div className="qa-info-section-actions">
          <Button
            onClick={() => setUsers((prev) => [...prev, emptyUserDraft(nextKey())])}
          >
            Add user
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
