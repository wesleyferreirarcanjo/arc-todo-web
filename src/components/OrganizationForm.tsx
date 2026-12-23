import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { FormEvent, useState } from 'react';
import { Button, Field, Notice } from 'arc-frontend/react';
import { DEFAULT_ORGANIZATION_COLOR } from '../lib/color/entityColor';
import type { CreateOrganizationInput } from '../types/organization';
import { ColorField } from './ColorField';

interface OrganizationFormProps {
  onSubmit: (input: CreateOrganizationInput) => Promise<void>;
}

export function OrganizationForm({ onSubmit }: OrganizationFormProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(DEFAULT_ORGANIZATION_COLOR);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;

    setLoading(true);
    setError(null);

    try {
      await onSubmit({
        name: name.trim(),
        color,
      });
      setName('');
      setColor(DEFAULT_ORGANIZATION_COLOR);
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this organization' }));
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      className="entity-form organization-form"
      onSubmit={handleSubmit}
      aria-labelledby="organizations-create-heading"
    >
      <div className="organization-form-header">
        <h2 id="organizations-create-heading">New organization</h2>
        <p className="organization-form-description">
          Create a workspace to group projects.
        </p>
      </div>

      {error && <Notice tone="danger" title={error} />}

      <Field
        label="Name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Acme Corp"
        required
      />

      <ColorField label="Accent color" name="Organization accent color" value={color} onChange={setColor} />

      <div className="organization-form-actions">
        <Button type="submit" variant="primary" disabled={loading}>
          {loading ? 'Creating...' : 'Create organization'}
        </Button>
      </div>
    </form>
  );
}
