import { ErrorAlert } from './ErrorAlert';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { deleteOrganization, updateOrganization } from '../lib/api/organizations';
import { getOrganizationColor } from '../lib/color/entityColor';
import { useDeferredDelete } from '../hooks/useDeferredDelete';
import type { Organization, UpdateOrganizationInput } from '../types/organization';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { UndoToast } from './UndoToast';

interface OrganizationListProps {
  organizations: Organization[];
  canManage?: boolean;
  onUpdated?: () => Promise<void>;
}

export function OrganizationList({
  organizations,
  canManage = false,
  onUpdated,
}: OrganizationListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [color, setColor] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pendingDeleteRef = useRef<Organization | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Organization | null>(null);

  const commitDelete = useCallback(async () => {
    const organization = pendingDeleteRef.current;
    if (!organization) return;

    setDeletingId(organization.id);
    setDeleteError(null);
    try {
      await deleteOrganization(organization.id);
      await onUpdated?.();
    } catch (err) {
      setDeleteError(userMessage(err, WEB_ERROR.DELETE, { thing: 'this organization' }));
    } finally {
      setDeletingId(null);
      pendingDeleteRef.current = null;
      setPendingDelete(null);
    }
  }, [onUpdated]);

  const deferredDelete = useDeferredDelete(commitDelete);

  function handleStartEdit(organization: Organization) {
    setName(organization.name);
    setSlug(organization.slug);
    setColor(getOrganizationColor(organization));
    setEditingId(organization.id);
  }

  function handleCancelEdit() {
    setEditingId(null);
    setName('');
    setSlug('');
    setColor('');
  }

  async function handleSave(organization: Organization) {
    if (!name.trim()) return;

    const input: UpdateOrganizationInput = {};
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim();

    if (trimmedName !== organization.name) input.name = trimmedName;
    if (trimmedSlug !== organization.slug) input.slug = trimmedSlug || undefined;
    if (color !== getOrganizationColor(organization)) input.color = color;

    if (Object.keys(input).length === 0) {
      handleCancelEdit();
      return;
    }

    setSaving(true);
    try {
      await updateOrganization(organization.id, input);
      await onUpdated?.();
      handleCancelEdit();
    } finally {
      setSaving(false);
    }
  }

  function handleDelete(organization: Organization) {
    pendingDeleteRef.current = organization;
    setPendingDelete(organization);
    deferredDelete.requestDelete();
  }

  const editing = organizations.find((organization) => organization.id === editingId) ?? null;

  return (
    <div className="entity-list organizations-list">
      {deleteError && <ErrorAlert>{deleteError}</ErrorAlert>}
      <ConfirmDialog
        open={deferredDelete.confirmOpen}
        title={`Delete "${pendingDelete?.name ?? 'this organization'}"?`}
        description="This will remove the organization and its projects."
        confirmLabel="Delete"
        variant="danger"
        loading={deletingId !== null}
        onConfirm={() => void deferredDelete.confirm()}
        onCancel={() => {
          pendingDeleteRef.current = null;
          setPendingDelete(null);
          deferredDelete.cancel();
        }}
      />
      <UndoToast
        open={deferredDelete.toastOpen}
        message="Organization deleted"
        onUndo={() => {
          pendingDeleteRef.current = null;
          setPendingDelete(null);
          deferredDelete.undo();
        }}
        onDismiss={() => {
          void deferredDelete.dismiss();
        }}
      />
      <Modal
        open={editing !== null}
        onClose={() => (saving ? undefined : handleCancelEdit())}
        title="Edit organization"
        titleId="edit-organization-title"
      >
        {editing && (
          <form
            className="entity-edit"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSave(editing);
            }}
          >
            <label>
              Name
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoFocus
              />
            </label>

            <label>
              Slug
              <input
                type="text"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="acme-corp"
              />
            </label>

            <label className="color-field">
              Accent color
              <div className="color-input-row">
                <input
                  type="color"
                  className="color-picker"
                  value={color}
                  onChange={(event) => setColor(event.target.value)}
                  aria-label="Organization accent color"
                />
                <span className="color-value">{color}</span>
              </div>
            </label>

            <div className="entity-edit-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !name.trim()}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={handleCancelEdit}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </Modal>
      {organizations.map((organization) => {
        const accent = getOrganizationColor(organization);
        const isDeleting = deletingId === organization.id;
        const cardStyle = { '--entity-accent': accent } as CSSProperties;

        return (
          <article
            key={organization.id}
            className="entity-card hub-card"
            style={cardStyle}
          >
            <h3 className="hub-card-title">
              <span className="hub-card-dot" aria-hidden="true" />
              {organization.name}
            </h3>
            <p className="entity-meta">{organization.slug}</p>
            <div className="hub-card-actions">
              <Link
                to={`/organizations/${organization.id}`}
                className="entity-card-action hub-card-open"
                aria-label={`Open projects: ${organization.name}`}
              >
                Open projects
              </Link>
              {canManage && (
                <>
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={isDeleting}
                    onClick={() => handleStartEdit(organization)}
                    aria-label={`Edit ${organization.name}`}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-quiet hub-card-delete"
                    disabled={isDeleting}
                    aria-label={`Delete ${organization.name}`}
                    onClick={() => void handleDelete(organization)}
                  >
                    {isDeleting ? 'Deleting...' : 'Delete'}
                  </button>
                </>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
