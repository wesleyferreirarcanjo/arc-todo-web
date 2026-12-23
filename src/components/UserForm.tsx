import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useState } from 'react';
import { Button, Checkbox, Field, Notice } from 'arc-frontend/react';
import { PasswordInput } from './PasswordInput';
import { ProjectAccessFieldset } from './ProjectAccessFieldset';
import { ApiError } from '../lib/api/client';
import type { CreateUserInput, ProjectOption } from '../types/user';

interface UserFormProps {
  projectOptions: ProjectOption[];
  onSubmit: (input: CreateUserInput) => Promise<void>;
}

export function UserForm({ projectOptions, onSubmit }: UserFormProps) {
  const [username, setUsername] = useState('');
  const [ssoAssign, setSsoAssign] = useState('');
  const [password, setPassword] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleProject(projectId: string) {
    setProjectIds((current) =>
      current.includes(projectId)
        ? current.filter((id) => id !== projectId)
        : [...current, projectId],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const input: CreateUserInput = {
        username: username.trim(),
        isAdmin,
        projectIds: isAdmin ? [] : projectIds,
      };
      const email = ssoAssign.trim();
      if (email) input.ssoAssign = email;
      if (password) input.password = password;

      await onSubmit(input);
      setUsername('');
      setSsoAssign('');
      setPassword('');
      setIsAdmin(false);
      setProjectIds([]);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this user' }));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      className="entity-form"
      onSubmit={handleSubmit}
      aria-labelledby="users-create-heading"
    >
      <div className="user-form-header">
        <h2 id="users-create-heading">New user</h2>
        <p className="user-form-description">
          Create a system user. Set SSO assign to their Google email so they can
          sign in. Password is optional when SSO-only mode is enabled.
        </p>
      </div>

      {error && <Notice tone="danger" title={error} />}

      <Field
        label="Username"
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        placeholder="jane"
        required
        autoComplete="off"
      />

      <Field
        label="SSO assign (Google email)"
        type="email"
        value={ssoAssign}
        onChange={(event) => setSsoAssign(event.target.value)}
        placeholder="jane@gmail.com"
        autoComplete="off"
      />

      <PasswordInput
        label="Password (optional)"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="Leave blank under SSO-only"
        minLength={6}
        autoComplete="new-password"
      />

      <Checkbox
        className="user-form-wide"
        label="System admin"
        checked={isAdmin}
        onChange={(event) => setIsAdmin(event.target.checked)}
      />

      {!isAdmin && (
        <ProjectAccessFieldset
          projectOptions={projectOptions}
          selectedIds={projectIds}
          onToggle={toggleProject}
        />
      )}

      <div className="user-form-actions">
        <Button type="submit" variant="primary" disabled={loading}>
          {loading ? 'Creating...' : 'Create user'}
        </Button>
      </div>
    </form>
  );
}
