import { useLayoutEffect, useRef, useState } from 'react';
import { Button, ConfirmDialog, Dialog, Field, Notice, Select, Switch } from 'arc-frontend/react';
import { createNotice, takeDownNews, updateNews, type NewsEntry } from '../../lib/api/news';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { KIND_LABEL } from './NewsCard';

/** The same limits as the API. */
const LIMITS = { notice: { title: 120, body: 2000 }, change: { title: 1000, body: 20000 } } as const;

export interface NoticeDialogProps {
  open: boolean;
  /** The entry to edit. Without it, the window writes a new notice. */
  entry?: NewsEntry;
  projects: { projectId: string; name: string }[];
  /** Chosen at first. */
  projectId?: string;
  onClose(): void;
  onSaved(entry: NewsEntry): void;
}

/** Give it a new `key` for every opening: the text and the id belong to one notice. */
export function NoticeDialog({ open, entry, projects, projectId, onClose, onSaved }: NoticeDialogProps) {
  const kind = entry?.kind ?? 'notice';
  const [project, setProject] = useState(projectId || projects[0]?.projectId || '');
  const [title, setTitle] = useState(entry?.title ?? '');
  const [body, setBody] = useState(entry?.body ?? '');
  const [important, setImportant] = useState(false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  /** Sent with every try, so a second press never makes a second notice. */
  const id = useRef(crypto.randomUUID());
  const windowRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const verb = entry ? 'save' : 'publish';
  const check = (name: 'title' | 'text', value: string, limit: number, canBeEmpty = false) => {
    if (!value.trim() && !canBeEmpty) return `Write a ${name} to ${verb}`;
    return value.trim().length > limit ? `Shorten the ${name} to ${limit} characters` : undefined;
  };
  const titleError = check('title', title, LIMITS[kind].title);
  const bodyError = check('text', body, LIMITS[kind].body, kind === 'change');

  function close() {
    if (title !== (entry?.title ?? '') || body !== (entry?.body ?? '')) setAsking(true);
    else onClose();
  }

  // After Escape several times a browser closes the window without asking, so Keep writing brings it back.
  // In an effect, because the question gives the focus back while it closes.
  useLayoutEffect(() => {
    if (!open || asking || windowRef.current?.open !== false) return;
    windowRef.current.showModal();
    titleRef.current?.focus();
  }, [open, asking]);

  async function save() {
    setChecked(true);
    if (titleError) return titleRef.current?.focus();
    if (bodyError) return bodyRef.current?.focus();
    setSaving(true);
    setProblem(null);
    const text = { title: title.trim(), body: body.trim() };
    const publish = () => createNotice({ id: id.current, projectId: project, important, ...text });
    try {
      let saved = await (entry ? updateNews(entry.id, text) : publish());
      // The first try arrived and only its answer was lost: what was changed since then still counts.
      if (!entry && (saved.projectId !== project || saved.important !== important)) {
        await takeDownNews(saved.id);
        id.current = crypto.randomUUID();
        saved = await publish();
      }
      if (saved.title !== text.title || saved.body !== text.body) saved = await updateNews(saved.id, text);
      onSaved(saved);
    } catch (error) {
      console.error(`Could not ${verb} a news entry`, error);
      setProblem(userMessage(error, entry ? WEB_ERROR.SAVE : WEB_ERROR.CREATE, { thing: entry ? 'this entry' : 'this notice' }));
      setSaving(false);
    }
  }

  return (
    <>
      {/* Before the window, so that on Discard it gives the focus back first and the window last. */}
      <ConfirmDialog
        open={asking}
        title={entry ? 'Discard your changes?' : 'Discard this notice?'}
        description="What you typed is lost."
        confirmLabel="Discard"
        cancelLabel="Keep writing"
        danger
        onConfirm={() => {
          setAsking(false);
          onClose();
        }}
        onCancel={() => setAsking(false)}
      />
      <Dialog
        ref={windowRef}
        open={open}
        onClose={close}
        dismissible={!saving}
        title={entry ? `Edit ${KIND_LABEL[kind].toLowerCase()}` : 'Write a notice'}
        footer={
          <>
            <Button disabled={saving} onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" icon={entry ? undefined : 'arrow-up'} busy={saving} onClick={() => void save()}>
              {entry ? 'Save' : 'Publish'}
            </Button>
          </>
        }
      >
        <div className="news-form">
          {entry ? null : (
            <Select
              label="Project"
              options={projects.map((row) => ({ value: row.projectId, label: row.name }))}
              value={project}
              onSelect={setProject}
              disabled={saving}
            />
          )}
          <Field
            ref={titleRef}
            label="Title"
            value={title}
            error={checked ? titleError : undefined}
            readOnly={saving}
            onChange={(event) => setTitle(event.target.value)}
            data-autofocus
          />
          <Field
            as="textarea"
            ref={bodyRef}
            rows={4}
            label="Text"
            value={body}
            error={checked ? bodyError : undefined}
            readOnly={saving}
            onChange={(event) => setBody(event.target.value)}
          />
          {entry ? null : (
            <Switch
              label="Important: also send a phone message"
              checked={important}
              disabled={saving}
              onChange={(event) => setImportant(event.target.checked)}
            />
          )}
          {problem ? <Notice tone="danger" title={problem} /> : null}
        </div>
      </Dialog>
    </>
  );
}
