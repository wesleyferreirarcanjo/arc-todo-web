import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useRef, useState } from 'react';
import { Button, Checkbox, ConfirmDialog, Field, Notice, Toast } from 'arc-frontend/react';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import { PasswordInput } from './PasswordInput';
import { ProjectAccessFieldset } from './ProjectAccessFieldset';
import { ApiError } from '../lib/api/client';
import type { ManagedUser, ProjectOption, UpdateUserInput } from '../types/user';
import { focusAfterDelete } from '../lib/ui/focusAfterDelete';

interface UserListProps {
  users: ManagedUser[];
  query: string;
  projectOptions: ProjectOption[];
  currentUserId: string;
  onUpdate: (userId: string, input: UpdateUserInput) => Promise<void>;
  onDelete: (userId: string) => Promise<void>;
}

export function matchesUserQuery(user: ManagedUser, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    user.username.toLowerCase().includes(needle) ||
    Boolean(user.ssoAssign?.toLowerCase().includes(needle))
  );
}

export function UserList({
  users,
  query,
  projectOptions,
  currentUserId,
  onUpdate,
  onDelete,
}: UserListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [ssoAssign, setSsoAssign] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ManagedUser | null>(null);
  const pendingDeleteRef = useRef<ManagedUser | null>(null);

  function startEdit(user: ManagedUser) {
    setEditingId(user.id);
    setPassword('');
    setSsoAssign(user.ssoAssign ?? '');
    setIsAdmin(user.isAdmin);
    setProjectIds(user.projectIds);
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setPassword('');
    setSsoAssign('');
    setProjectIds([]);
    setError(null);
  }

  function toggleProject(projectId: string) {
    setProjectIds((current) =>
      current.includes(projectId)
        ? current.filter((id) => id !== projectId)
        : [...current, projectId],
    );
  }

  async function handleSave(event: FormEvent, user: ManagedUser) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const input: UpdateUserInput = {
      isAdmin,
      projectIds: isAdmin ? [] : projectIds,
      ssoAssign: ssoAssign.trim() || null,
    };
    if (password.trim()) {
      input.password = password;
    }

    try {
      await onUpdate(user.id, input);
      cancelEdit();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'this user' }));
      }
    } finally {
      setLoading(false);
    }
  }

  const deferredDelete = useDeferredDelete(async () => {
    const user = pendingDeleteRef.current;
    if (!user) return;

    setLoading(true);
    setError(null);
    try {
      await onDelete(user.id);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this user' }));
      }
    } finally {
      setLoading(false);
      pendingDeleteRef.current = null;
      setPendingDelete(null);
    }
  });

  function handleDelete(user: ManagedUser) {
    pendingDeleteRef.current = user;
    setPendingDelete(user);
    deferredDelete.requestDelete();
  }

  function projectSummary(user: ManagedUser) {
    if (user.isAdmin) return 'All projects (admin)';
    if (user.projectIds.length === 0) return 'No projects assigned';
    const names = user.projectIds
      .map((id) => projectOptions.find((project) => project.id === id)?.name)
      .filter(Boolean);
    return names.join(', ');
  }

  const visibleUsers = users.filter((user) => matchesUserQuery(user, query));

  return (
    <div className="entity-list">
      {error && <Notice tone="danger" title={error} />}
      {visibleUsers.map((user) => {
        const isEditing = editingId === user.id;
        const isSelf = user.id === currentUserId;

        return (
          <article key={user.id} className="entity-card management-card">
            {isEditing ? (
              <form
                className="entity-edit"
                onSubmit={(event) => void handleSave(event, user)}
              >
                <h3>{user.username}</h3>

                <Field
                  label="SSO assign (Google email)"
                  type="email"
                  value={ssoAssign}
                  onChange={(event) => setSsoAssign(event.target.value)}
                  placeholder="Clear to disable Google sign-in"
                  autoComplete="off"
                />

                <PasswordInput
                  label="New password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Leave blank to keep current password"
                  minLength={6}
                  autoComplete="new-password"
                />

                <Checkbox
                  label="System admin"
                  checked={isAdmin}
                  disabled={isSelf && isAdmin}
                  onChange={(event) => setIsAdmin(event.target.checked)}
                />

                {!isAdmin && (
                  <ProjectAccessFieldset
                    projectOptions={projectOptions}
                    selectedIds={projectIds}
                    onToggle={toggleProject}
                  />
                )}

                <div className="entity-edit-actions">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={loading}
                  >
                    {loading ? 'Saving...' : 'Save'}
                  </Button>
                  <Button
                    disabled={loading}
                    onClick={cancelEdit}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <h2 className="hub-card-title">
                  <span
                    className={`hub-card-dot${user.isAdmin ? '' : ' is-muted'}`}
                    aria-hidden="true"
                  />
                  {user.username}
                </h2>
                <p className="entity-meta">
                  {[
                    user.isAdmin ? 'Admin' : 'User',
                    projectSummary(user),
                    `SSO: ${user.ssoAssign || 'not assigned'}`,
                  ].join(' · ')}
                </p>
                <div className="entity-actions">
                  <Button
                    variant="link"
                    onClick={() => startEdit(user)}
                  >
                    Edit
                  </Button>
                  {!isSelf && (
                    <Button
                      variant="quiet-danger"
                      disabled={loading}
                      onClick={() => void handleDelete(user)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </>
            )}
          </article>
        );
      })}
      <ConfirmDialog
        open={deferredDelete.confirmOpen}
        title="Delete user"
        description={`Delete user "${pendingDelete?.username ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        returnFocus={focusAfterDelete}
        busy={loading}
        onConfirm={deferredDelete.confirm}
        onCancel={deferredDelete.cancel}
      />
      <Toast
        open={deferredDelete.toastOpen}
        message="User deleted"
        actionLabel="Undo"
        onAction={deferredDelete.undo}
        onDismiss={deferredDelete.dismiss}
      />
    </div>
  );
}
