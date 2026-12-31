import { Button, Dialog, Field, Notice, Select } from 'arc-frontend/react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchOrganizations } from '../../lib/api/organizations';
import { fetchProjects } from '../../lib/api/projects';
import { createSeoSite } from '../../lib/api/seo';
import { catalogMessage, userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { Organization } from '../../types/organization';
import type { Project } from '../../types/project';

export function NewSiteDialog(props: {
  open: boolean;
  /** Filled into Site address. */
  domain?: string;
  onClose(): void;
}) {
  const navigate = useNavigate();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [orgId, setOrgId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [hostname, setHostname] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const projectOptions = useMemo(
    () => (projects ?? []).filter((project) => project.organizationId === orgId),
    [projects, orgId],
  );

  function chooseOrg(value: string, all: Project[]) {
    const own = all.filter((project) => project.organizationId === value);
    setOrgId(value);
    setProjectId(own.length === 1 ? own[0].id : '');
  }

  // Organizations and projects are read on demand, to keep the page at one request per list.
  useEffect(() => {
    if (!props.open) return;
    let cancelled = false;
    setHostname(props.domain ?? '');
    setCreateError(null);
    setOrgId('');
    setProjectId('');
    async function load() {
      try {
        const orgs = await fetchOrganizations();
        const all = (await Promise.all(orgs.map((org) => fetchProjects(org.id)))).flat();
        if (cancelled) return;
        setOrganizations(orgs);
        setProjects(all);
        if (orgs.length === 1) chooseOrg(orgs[0].id, all);
      } catch (err) {
        if (!cancelled) setCreateError(userMessage(err, WEB_ERROR.LOAD, { thing: 'your projects' }));
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [props.open, props.domain]);

  async function handleCreate() {
    if (!orgId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_ORG));
      return;
    }
    if (!projectId) {
      setCreateError(catalogMessage(WEB_ERROR.VAL_PROJECT));
      return;
    }
    const address = hostname.trim();
    if (!address) {
      setCreateError(catalogMessage('ERR-ARC-SEO-01'));
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await createSeoSite(orgId, projectId, { hostname: address });
      props.onClose();
      navigate(`/organizations/${orgId}/projects/${projectId}/seo/${created.id}`);
    } catch (err) {
      setCreateError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this SEO site' }));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={props.open}
      onClose={() => (creating ? undefined : props.onClose())}
      title="New SEO site"
    >
      <div className="names-create-form">
        {projects?.length === 0 && (
          <p>
            <Link to="/organizations" className="text-link">
              Open a project
            </Link>{' '}
            first.
          </p>
        )}
        <Select
          label="Organization"
          aria-label="Organization"
          value={orgId}
          onSelect={(value) => chooseOrg(value, projects ?? [])}
          options={[
            { value: '', label: 'Select organization' },
            ...organizations.map((org) => ({ value: org.id, label: org.name })),
          ]}
        />
        <Select
          label="Project"
          aria-label="Project"
          value={projectId}
          onSelect={setProjectId}
          disabled={!orgId}
          options={[
            { value: '', label: 'Select project' },
            ...projectOptions.map((project) => ({ value: project.id, label: project.name })),
          ]}
        />
        <Field
          label="Site address"
          value={hostname}
          onChange={(event) => setHostname(event.target.value)}
          placeholder="example.com"
          data-autofocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleCreate();
            }
          }}
        />
        {createError && <Notice tone="danger" title={createError} />}
        <div className="hub-actions">
          <Button variant="primary" disabled={creating} onClick={() => void handleCreate()}>
            {creating ? 'Creating...' : 'Create'}
          </Button>
          <Button disabled={creating} onClick={props.onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
