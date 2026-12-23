import { useState } from 'react';
import { Button, Checkbox, ConfirmDialog, Dialog, Field, Notice, SearchField, Segmented, Select } from 'arc-frontend/react';
import { DesignPageBrowser, type BrowserProps } from './DesignPageBrowser';
import type { DesignFolder, DesignOrganizationAction, DesignPageSummary, DesignTag } from '../../types/design';

export interface PageActions {
  onAdd: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (page: DesignPageSummary) => void;
  onOrganize: (input: DesignOrganizationAction) => Promise<void>;
}

export function PagesPanel({ readOnly, onAdd, onRename, onDelete, onOrganize, ...props }:
  BrowserProps & PageActions & { readOnly: boolean }) {
  return <DesignPageBrowser {...props} actions={readOnly ? undefined : { onAdd, onRename, onDelete, onOrganize }} allowCopy />;
}

interface Choice {
  id: string;
  name: string;
  color?: string;
}

export function Choices({ label, items, selected, change }: {
  label: string; items: Choice[]; selected: string[]; change: (ids: string[]) => void;
}) {
  const [q, setQ] = useState('');
  const shown = items.filter((item) => item.name.toLowerCase().includes(q.toLowerCase()));
  return <fieldset className="design-choices">
    <legend>{label}</legend>
    {items.length > 5 && <SearchField size="sm" label={`Search ${label}`}
      placeholder={`Search ${label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />}
    <div>
      {shown.map((item) => <div key={item.id} className="design-choice">
        <Checkbox label={item.name} checked={selected.includes(item.id)} onChange={(e) =>
          change(e.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />
        {item.color && <span className="design-tag-dot" style={{ background: item.color }} />}
      </div>)}
      {!shown.length && <span>No {label.toLowerCase()} found</span>}
    </div>
  </fieldset>;
}

export function OrganizeDialog({ ids, folder, destinations, tags, tasks, close, submit, busy, error }: {
  ids: string[]; folder?: DesignFolder; destinations: Choice[]; tags: DesignTag[]; tasks: Choice[];
  close: () => void; submit: (action: DesignOrganizationAction) => void; busy: boolean; error: string;
}) {
  const [destination, setDestination] = useState(folder?.parent_id ?? '');
  const [mode, setMode] = useState('Move');
  const [selected, setSelected] = useState<string[]>([]);
  const task = mode === 'Tasks';
  return <Dialog open size="sm" onClose={close} title={folder ? `Move ${folder.name}` : `Organize pages (${ids.length})`}>
    <div className="design-organize">
      {!folder && <Segmented label="Change" value={mode} onSelect={(next) => { setMode(next); setSelected([]); }}
        options={['Move', 'Tags', 'Tasks'].map((action) => ({ value: action, label: action }))} />}
      {mode === 'Move' ? <>
        <Select label="Destination" value={destination} onSelect={setDestination}
          options={[{ value: '', label: 'Root' }, ...destinations.map((item) => ({ value: item.id, label: item.name }))]} />
        <Button variant="primary" disabled={busy} onClick={() => submit(folder
          ? { action: 'move_folder', folder_id: folder.id, parent_id: destination || null }
          : { action: 'organize_pages', page_ids: ids, folder_id: destination || null })}>Move here</Button>
      </> : <>
        <Choices key={mode} label={mode} items={task ? tasks : tags} selected={selected} change={setSelected} />
        <div className="design-page-tools">
          <Button variant="primary" disabled={busy || !selected.length} onClick={() => submit({ action: 'organize_pages', page_ids: ids,
            ...(task ? { add_task_ids: selected } : { add_tag_ids: selected }) })}>{task ? 'Link tasks' : 'Add tags'}</Button>
          <Button disabled={busy || !selected.length} onClick={() => submit({
            action: 'organize_pages', page_ids: ids, ...(task ? { remove_task_ids: selected } : { remove_tag_ids: selected }),
          })}>{task ? 'Unlink tasks' : 'Remove tags'}</Button>
        </div>
      </>}
      {error && <Notice tone="danger" data-organize-error tabIndex={-1} title={`${error} Try again.`} />}
    </div>
  </Dialog>;
}

export function TagDialog({ tags, pages, submit, close, busy, error }: {
  tags: DesignTag[]; pages: DesignPageSummary[]; submit: (action: DesignOrganizationAction) => void;
  close: () => void; busy: boolean; error: string;
}) {
  const [tag, setTag] = useState<DesignTag>();
  const [deleting, setDeleting] = useState(false);
  return <Dialog open size="sm" onClose={close} title="Manage tags">
    <div className="design-organize">
      <div className="design-page-tools">
        <Button onClick={() => setTag(undefined)} pressed={!tag}>New tag</Button>
        {tags.map((item) => <Button key={item.id} pressed={item.id === tag?.id}
          onClick={() => setTag(item)}><span className="design-tag-dot" style={{ background: item.color }} />{item.name}</Button>)}
      </div>
      <form key={tag?.id} className="design-organize" onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const name = String(data.get('name')).trim();
        const color = String(data.get('color'));
        if (name) submit(tag ? { action: 'update_tag', tag_id: tag.id, name, color } : { action: 'create_tag', name, color });
      }}>
        <Field label="Tag name" required pattern=".*\S.*" name="name" defaultValue={tag?.name} />
        <Field label="Color" type="color" name="color" defaultValue={tag?.color} />
        <div className="design-page-tools">
          <Button variant="primary" type="submit" disabled={busy}>{tag ? 'Save tag' : 'Create tag'}</Button>
          {tag && <Button variant="danger" disabled={busy} onClick={() => setDeleting(true)}>Delete tag</Button>}
        </div>
      </form>
      {error && <Notice tone="danger" data-organize-error tabIndex={-1} title={`${error} Try again.`} />}
      {tag && <ConfirmDialog open={deleting} danger title={`Delete ${tag.name}?`}
        description={`This removes the tag from ${pages.filter((p) => p.tag_ids.includes(tag.id)).length} pages.`}
        confirmLabel="Delete tag" onCancel={() => setDeleting(false)}
        onConfirm={() => { setDeleting(false); submit({ action: 'delete_tag', tag_id: tag.id }); }} />}
    </div>
  </Dialog>;
}
