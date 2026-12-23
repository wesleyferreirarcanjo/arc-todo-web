import '../../styles/design-pages.css';
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { CaretDown, CaretRight, FolderPlus, Folder, File, Tag, SquaresFour, FunnelSimple, MagnifyingGlass } from '@phosphor-icons/react';
import { REVIEW_STATE_LABEL, REVIEW_STATE_TONE, reviewStateOf, type ReviewState } from '../../lib/design/changes';
import type { DesignFolder, DesignOrganization, DesignOrganizationAction, DesignPageSummary } from '../../types/design';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { isPageChanged } from '../../lib/design/changes';
import { Button } from 'arc-frontend/react';
import { ConfirmDialog } from '../ConfirmDialog';
import { MoreVerticalIcon, NewTaskIcon } from '../icons';
import { Choices, CopyId, OrganizeDialog, TagDialog, type PageActions } from './PagesPanel';

export interface BrowserProps extends DesignOrganization {
  pages: DesignPageSummary[];
  currentId: string | null;
  onSelect: (id: string) => void;
  tasks?: { id: string; title: string; displayId?: string }[];
  actions?: PageActions;
  allowCopy?: boolean;
  /** When set, Search pages opens Find a page instead of filtering the tree in place. */
  onFind?: () => void;
}

type Item = DesignPageSummary | DesignFolder;
type Draft = { item?: Item; parent?: string; label: string; name: string };
const empty = { query: '', from: '', to: '', comments: false, tags: [] as string[], tasks: [] as string[], folders: [] as string[], review: '' as ReviewState | '' };
const toggle = (ids: string[], id: string) => ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id];
const matches = (filter: string[], ids: string[]) => !filter.length || filter.some((id) => ids.includes(id));
const parent = (item: Item) => 'kind' in item ? item.folder_id : item.parent_id;
const order = (a: Item, b: Item) => a.sort_order - b.sort_order;
const dateFormat = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function DesignPageBrowser({ pages, folders, tags, currentId, onSelect, tasks = [], actions, allowCopy, onFind }: BrowserProps) {
  const lookup = new Map(folders.map((folder) => [folder.id, folder]));
  function ancestors(id: string | null) {
    const path: string[] = [];
    while (id && lookup.has(id) && !path.includes(id)) {
      path.unshift(id);
      id = lookup.get(id)!.parent_id;
    }
    return path;
  }
  const pathName = (ids: string[]) => ids.map((id) => lookup.get(id)!.name).join(' / ');
  const [expanded, setExpanded] = useState(() => ancestors(pages.find((p) => p.id === currentId)?.folder_id ?? null));
  const [selected, setSelected] = useState<string[]>([]);
  const [filters, setFilters] = useState(empty);
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [move, setMove] = useState<{ ids: string[]; folder?: DesignFolder }>();
  const [manage, setManage] = useState(false);
  const [remove, setRemove] = useState<DesignFolder>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [drag, setDrag] = useState<Item>();
  const [drop, setDrop] = useState('');
  const retry = useRef<() => void>(undefined);
  const search = useRef<HTMLInputElement>(null);
  const finder = useRef<HTMLButtonElement>(null);
  const searchEl = () => search.current ?? finder.current;
  const radio = useId();
  const root = useRef<HTMLElement>(null);
  const currentFolders = ancestors(pages.find((p) => p.id === currentId)?.folder_id ?? null);
  // Open the folders that hold the open page (it may come from Find a page), then keep it in sight.
  useEffect(() => {
    setExpanded((ids) => [...new Set([...ids, ...currentFolders])]);
    const frame = requestAnimationFrame(() =>
      root.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [currentId]);
  const query = filters.query.trim().toLowerCase();
  const filtered = !!(query || filters.from || filters.to || filters.comments || filters.tags.length ||
    filters.tasks.length || filters.folders.length || filters.review);
  const foldersByName = folders.map((f) => ({ id: f.id, name: pathName(ancestors(f.id)) }));
  const taskNames = new Map(tasks.map((t) => [t.id, [t.displayId, t.title].filter(Boolean).join(' ')]));
  const linked = new Set(pages.flatMap((p) => p.task_ids));
  for (const id of linked) if (!taskNames.has(id)) taskNames.set(id, id);
  const taskOptions = Array.from(taskNames, ([id, name]) => ({ id, name }));
  const counts = new Map<string, number>();
  const visible = pages.filter((p) => {
    const chain = ancestors(p.folder_id);
    if (filtered) {
      const day = filters.from || filters.to ? dateFormat.format(new Date(p.updated_at)) : '';
      if (!(p.name.toLowerCase().includes(query) || chain.some((id) => lookup.get(id)!.name.toLowerCase().includes(query)))
        || !matches(filters.folders, chain) || !matches(filters.tags, p.tag_ids) || !matches(filters.tasks, p.task_ids)
        || (filters.comments && !p.open_comment_count) || (filters.review && reviewStateOf(p) !== filters.review) || (filters.from && day < filters.from) || (filters.to && day > filters.to)) return false;
    }
    for (const id of chain) counts.set(id, (counts.get(id) ?? 0) + 1);
    return true;
  });
  const open = (id: string) => filtered || expanded.includes(id);
  const rows: Item[] = visible.filter((p) => p.kind === 'components');
  const groups = new Map<string | null, Item[]>();
  for (const item of [...folders.filter((f) => !filtered || counts.has(f.id)).sort(order),
    ...visible.filter((p) => p.kind === 'screen').sort(order)]) {
    const key = parent(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  function visit(id: string | null) {
    for (const item of groups.get(id) ?? []) {
      rows.push(item);
      if (!('kind' in item) && open(item.id)) visit(item.id);
    }
  }
  visit(null);
  const chosen = rows.filter((item) => 'kind' in item && selected.includes(item.id)).map((item) => item.id);

  const dragging = new Set(drag ? (chosen.includes(drag.id) ? chosen : [drag.id]) : []);

  function close() {
    setMove(undefined);
    setManage(false);
    setRemove(undefined);
    setDraft(undefined);
    setError('');
    retry.current = undefined;
  }

  async function run(job: () => Promise<void>, message: string, focus?: string) {
    if (busy || !actions) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await job();
      close();
      setStatus(message);
      if (focus) requestAnimationFrame(() => {
        const target = root.current?.querySelector<HTMLButtonElement>(`[data-page-key="${focus}"]`);
        (target ?? searchEl())?.focus();
      });
    } catch (err) {
      setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the changes' }));
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-organize-error]')?.focus());
      retry.current = () => void run(job, message, focus);
    } finally {
      setBusy(false);
    }
  }

  function organize(action: DesignOrganizationAction, focus?: string) {
    void run(async () => {
      await actions!.onOrganize(action);
      const destination = 'parent_id' in action ? action.parent_id : 'folder_id' in action ? action.folder_id : null;
      if (destination) setExpanded((ids) => [...new Set([...ids, ...ancestors(destination)])]);
    }, action.action === 'move_folder' || 'before_page_id' in action ? 'Moved' : 'Changes saved', focus);
  }

  function rename(item: Item) {
    setDraft({ item, label: 'kind' in item ? 'Page name' : 'Folder name', name: item.name });
  }

  function edit(d: Draft) {
    return <form className="design-page-tools" onSubmit={(e) => {
      e.preventDefault();
      const name = d.name.trim();
      if (!name) return;
      const item = d.item;
      if (item && 'kind' in item) void run(() => actions!.onRename(item.id, name), 'Page renamed', item.id);
      else if (item) organize({ action: 'rename_folder', name, folder_id: item.id }, item.id);
      else if (d.label === 'New page name') void run(() => actions!.onAdd(name), 'Page added', 'search');
      else organize({ action: 'create_folder', name, parent_id: d.parent ?? null }, d.parent ?? 'search');
    }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); searchEl()?.focus(); } }}>
      <input className="design-inline-input" autoFocus onFocus={(e) => e.target.select()} required aria-label={d.label}
        value={d.name} onChange={(e) => setDraft({ ...d, name: e.target.value })} />
      <Button variant="primary" size="sm" type="submit" disabled={busy || !d.name.trim()}>Save</Button>
      <Button size="sm" variant="quiet" onClick={() => { close(); searchEl()?.focus(); }}>Cancel</Button>
    </form>;
  }

  function relocate(item: Item, destination: string | null, before?: string) {
    if ('kind' in item) organize({ action: 'organize_pages', page_ids: dragging.has(item.id) ? [...dragging] : [item.id], folder_id: destination, before_page_id: before }, item.id);
    else organize({ action: 'move_folder', folder_id: item.id, parent_id: destination, before_folder_id: before }, item.id);
  }

  function cancelDrag() {
    setDrag(undefined);
    setDrop('');
  }

  function target(e: DragEvent, item: Item, commit: boolean) {
    if (!drag || filtered || !actions || dragging.has(item.id) || ('kind' in item && item.kind === 'components')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientY - rect.top) / rect.height;
    const inside = !('kind' in item) && ('kind' in drag || (ratio >= 0.25 && ratio <= 0.75));
    if (!inside && ('kind' in drag) !== ('kind' in item)) return;
    const dest = inside ? item.id : parent(item);
    if (!('kind' in drag) && ancestors(dest).includes(drag.id)) return;
    e.preventDefault();
    const after = ratio > 0.5;
    if (!commit) return setDrop(item.id + (inside ? ' inside' : after ? ' after' : ' before'));
    const siblings = groups.get(dest)?.filter((v) => ('kind' in v) === ('kind' in item) && !dragging.has(v.id)) ?? [];
    relocate(drag, dest, inside ? undefined : after ? siblings[siblings.indexOf(item) + 1]?.id : item.id);
    cancelDrag();
  }

  return <section ref={root} className="design-panel design-pages" aria-label="Pages" aria-busy={busy}
    onKeyDown={(e) => {
      if (e.key === 'Escape' && drag) { cancelDrag(); setStatus('Move canceled'); e.stopPropagation(); }
    }}>
    <header className="design-panel-head" data-drop={drop === 'root' ? 'inside' : undefined}
      onDragOver={(e) => {
        if (drag && !filtered) { e.preventDefault(); setDrop('root'); }
      }}
      onDragLeave={() => setDrop('')}
      onDrop={(e) => {
        if (drag && !filtered) { e.preventDefault(); relocate(drag, null); cancelDrag(); }
      }}>
      <h2>{drag ? 'Root' : 'Pages'}</h2>
      {!actions && <span className="design-folder-count">{pages.length}</span>}
      {actions && <div className="design-header-group">
        <Button size="sm" variant="quiet" title="Manage tags" aria-label="Manage tags" onClick={() => setManage(true)}><Tag /></Button>
        <Button size="sm" variant="quiet" title="New folder" aria-label="New folder"
          onClick={() => setDraft({ label: 'New folder name', name: 'New folder' })}><FolderPlus /></Button>
        <Button size="sm" title="Add page" aria-label="Add page" onClick={() =>
          setDraft({ label: 'New page name', name: `Page ${pages.filter((p) => p.kind === 'screen').length + 1}` })}>
          <NewTaskIcon className="arc-icon" />
        </Button>
      </div>}
    </header>
    <div className="design-page-tools">
      {onFind ? (
        <button ref={finder} type="button" className="design-page-find" data-page-search onClick={onFind}>
          <MagnifyingGlass aria-hidden />
          <span>Search pages</span>
          <kbd aria-hidden>/</kbd>
        </button>
      ) : (
        <input ref={search} type="search" className="design-inline-input" aria-label="Search pages" placeholder="Search pages"
          value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} />
      )}
      <button type="button" className="icon-btn design-page-filters" aria-label="Filters" title="Filters" aria-expanded={showFilters}
        onClick={() => setShowFilters(!showFilters)}>
        <FunnelSimple aria-hidden className="icon-btn-glyph" />
      </button>
      {filtered && <Button size="sm" variant="quiet" onClick={() => {
        setFilters(empty); setShowFilters(false);
        searchEl()?.focus();
      }}>Clear all</Button>}
    </div>
    {showFilters && <div className="design-organize">
      <label><input type="checkbox" checked={filters.comments}
        onChange={(e) => setFilters({ ...filters, comments: e.target.checked })} />Unresolved comments</label>
      <label>Edited from<input type="date" className="design-inline-input" value={filters.from}
        onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
      <label>Through<input type="date" className="design-inline-input" value={filters.to}
        onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
      <fieldset className="design-review-filter">
        <legend>Review state</legend>
        {(['', ...Object.keys(REVIEW_STATE_LABEL)] as (ReviewState | '')[]).map((value) => <label key={value}>
          <input type="radio" name={radio} checked={filters.review === value}
            onChange={() => setFilters({ ...filters, review: value })} />{value ? REVIEW_STATE_LABEL[value] : 'Any'}
        </label>)}
      </fieldset>
      <Choices label="Folders" items={foldersByName} selected={filters.folders} change={(folders) => setFilters({ ...filters, folders })} />
      <Choices label="Tags" items={tags} selected={filters.tags} change={(tags) => setFilters({ ...filters, tags })} />
      <Choices label="Tasks" items={taskOptions.filter((t) => linked.has(t.id))} selected={filters.tasks}
        change={(tasks) => setFilters({ ...filters, tasks })} />
    </div>}
    {actions && chosen.length > 0 && <div className="design-page-tools">
      <span>{chosen.length} selected</span>
      <Button variant="primary" size="sm" onClick={() => setMove({ ids: chosen })}>Organize</Button>
      <Button size="sm" variant="quiet" onClick={() => { setSelected([]); searchEl()?.focus(); }}>Clear</Button>
    </div>}
    {actions && draft && !draft.item && edit(draft)}
    <span className="sr-only" role="status">{status}</span>
    {error && !move && !manage && <div className="design-page-tools" role="alert" data-organize-error tabIndex={-1}>
      {error}<Button variant="primary" size="sm" onClick={() => retry.current?.()}>Retry</Button>
    </div>}
    {!rows.length && <p className="design-panel-empty">No matching pages</p>}
    <ul className="design-page-list">
      {rows.map((item) => {
        const { id, name } = item;
        const page = 'kind' in item ? item : undefined;
        const folder = 'kind' in item ? undefined : item;
        const editable = !!actions && page?.kind !== 'components';
        const movable = editable && !filtered && !busy && !draft;
        const path = ancestors(parent(item));
        const title = [...path.map((key) => lookup.get(key)!.name), name].join(' / ');
        const Icon = folder ? Folder : page?.kind === 'components' ? SquaresFour : File;
        const Chevron = open(id) ? CaretDown : CaretRight;
        const review = page && reviewStateOf(page);
        const badges = tags.filter((tag) => page?.tag_ids.includes(tag.id));
        const holdsCurrent = !!folder && !open(id) && currentFolders.includes(id);
        return <li key={id} className={`design-page-row${id === currentId ? ' is-current' : ''}${dragging.has(id) ? ' is-dragging' : ''}`}
          data-has-current={holdsCurrent || undefined}
          style={{ '--depth': Math.min(5, path.length) } as CSSProperties}
          data-drop={drop.startsWith(id + ' ') ? drop.split(' ')[1] : undefined}
          draggable={movable}
          onDragStart={(e) => { if (movable) { e.dataTransfer?.setData('text/plain', id); setDrag(item); setStatus(`Moving ${name}`); } }}
          onDragOver={(e) => target(e, item, false)} onDragLeave={() => setDrop('')}
          onDrop={(e) => target(e, item, true)} onDragEnd={cancelDrag}>
          {actions && draft?.item?.id === id ? edit(draft) : <>
            {editable && page && <input type="checkbox" aria-label={`Select ${name}`} checked={selected.includes(id)}
              onChange={() => setSelected(toggle(selected, id))} />}
            <button type="button" className="design-page-main" title={title} data-page-key={id}
              aria-label={page && isPageChanged(page) ? `${name}, changed` : name} aria-current={id === currentId ? 'page' : undefined}
              aria-expanded={folder ? open(id) : undefined} aria-disabled={folder && filtered ? true : undefined}
              aria-keyshortcuts={movable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
              onClick={() => {
                if (page) { if (id !== currentId || !actions) onSelect(id); }
                else if (!filtered) setExpanded(toggle(expanded, id));
              }}
              onDoubleClick={() => { if (editable) rename(item); }}
              onKeyDown={(e) => {
                if (!movable || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
                e.preventDefault();
                e.stopPropagation();
                const siblings = groups.get(parent(item))!.filter((v) => ('kind' in v) === !!page);
                const index = siblings.indexOf(item);
                const up = e.key === 'ArrowUp';
                if (siblings[index + (up ? -1 : 1)]) relocate(item, parent(item), siblings[index + (up ? -1 : 2)]?.id);
              }}>
              {folder && <Chevron aria-hidden weight="bold" className="arc-icon" />}
              <Icon aria-hidden weight={folder && open(id) ? 'fill' : 'regular'} />
              <span className="design-page-name">{name}</span>
              {holdsCurrent && <span className="design-page-holds" role="img" aria-label="Contains the open page" />}
              {folder && <span className="design-folder-count">{counts.get(id) ?? 0}</span>}
              {badges.slice(0, 2).map((tag) => <span key={tag.id} title={tag.name} aria-label={tag.name}
                className="design-tag-dot" style={{ background: tag.color }} />)}
              {review && review !== 'none' && <span className={`badge ${REVIEW_STATE_TONE[review]} design-page-review`}>
                {REVIEW_STATE_LABEL[review]}</span>}
              {!!page?.open_comment_count && <span className="design-page-badge" title="Open comments">{page.open_comment_count}</span>}
              {page && isPageChanged(page) && <span className="badge badge-warning design-change-badge" aria-hidden>Changed</span>}
            </button>
            {(editable || (allowCopy && page)) && <details className="design-menu"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector('summary')?.focus();
                }
              }}
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
              <summary aria-label={`Options for ${name}`}><MoreVerticalIcon className="arc-icon" /></summary>
              <div className="design-menu-list" onClick={(e) => {
                if (e.target instanceof HTMLButtonElement && !e.target.classList.contains('arc-btn')) {
                  const menu = e.currentTarget.closest('details')!;
                  menu.open = false;
                  menu.querySelector('summary')?.focus();
                }
              }}>
                <span className="design-page-path">{title}</span>
                {badges.length > 0 && <span className="design-page-path">{badges.map((t) => t.name).join(', ')}</span>}
                {page?.task_ids.map((key) => <span key={key} className="design-page-path">{taskNames.get(key)}</span>)}
                {page && allowCopy && <CopyId id={id} label="Copy page ID" />}
                {editable && <>
                  <button type="button" onClick={() => rename(item)}>Rename</button>
                  <button type="button" onClick={() => setMove({ ids: page ? [id] : [], folder })}>Move to</button>
                  {folder && <button type="button" onClick={() => setDraft({
                    label: 'New folder name', name: 'New folder', parent: id,
                  })}>New subfolder</button>}
                  <button type="button" className="is-danger" onClick={() => page ? actions!.onDelete(page) : setRemove(folder)}>Delete</button>
                </>}
              </div>
            </details>}
          </>}
        </li>;
      })}
    </ul>
    {actions && move && <OrganizeDialog {...move} tags={tags} tasks={taskOptions}
      destinations={foldersByName.filter((f) => !move.folder || !ancestors(f.id).includes(move.folder.id))}
      busy={busy} error={error} close={close} submit={(action) => organize(action, move.folder?.id ?? move.ids[0])} />}
    {actions && manage && <TagDialog tags={tags} pages={pages} submit={organize} close={close} busy={busy} error={error} />}
    {actions && remove && <ConfirmDialog open variant="danger" title={`Delete ${remove.name}?`}
      description="Pages and subfolders move up one level." confirmLabel="Delete folder" onCancel={close}
      onConfirm={() => { setRemove(undefined); organize({ action: 'delete_folder', folder_id: remove.id }, 'search'); }} />}
  </section>;
}
