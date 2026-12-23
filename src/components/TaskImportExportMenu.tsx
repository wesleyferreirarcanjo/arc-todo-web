import { catalogMessage, WEB_ERROR } from '../lib/errors/messages';
import { useEffect, useRef, useState } from 'react';
import { Button, Input, MenuRow, Popover } from 'arc-frontend/react';
import { fetchAllTasks } from '../lib/api/todos';
import {
  exportTasks,
  importTaskRows,
  parseTaskFile,
  selfCheckTaskImportExport,
} from '../lib/tasks/taskImportExport';
import type { ListTasksQuery, TaskExportFormat, TaskWithContext } from '../types/todo';

interface TaskImportExportMenuProps {
  tasks: TaskWithContext[];
  query: ListTasksQuery;
  onImported: () => Promise<void>;
}

const EXPORT_FORMATS: { format: TaskExportFormat; label: string }[] = [
  { format: 'json', label: 'JSON' },
  { format: 'csv', label: 'CSV' },
  { format: 'md', label: 'Markdown' },
  { format: 'xlsx', label: 'XLSX' },
];

export function TaskImportExportMenu({
  tasks,
  query,
  onImported,
}: TaskImportExportMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (import.meta.env.DEV) {
      selfCheckTaskImportExport();
    }
  }, []);

  async function handleExport(scope: 'filtered' | 'all', format: TaskExportFormat) {
    setBusy(true);
    setError(null);
    setMessage(null);
    setMenuOpen(false);

    try {
      const exportTasksData =
        scope === 'filtered' ? tasks : await fetchAllTasks();
      if (exportTasksData.length === 0) {
        setError(catalogMessage(WEB_ERROR.EXPORT_EMPTY));
        return;
      }

      exportTasks(
        exportTasksData,
        format,
        scope === 'filtered' ? query : undefined,
      );
      setMessage(
        `Exported ${exportTasksData.length} task${exportTasksData.length === 1 ? '' : 's'} as ${format.toUpperCase()}.`,
      );
    } catch (exportError) {
      const text =
        exportError instanceof Error ? exportError.message : 'Export failed.';
      setError(text);
    } finally {
      setBusy(false);
    }
  }

  function handleImportClick() {
    setMenuOpen(false);
    fileInputRef.current?.click();
  }

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const { rows } = await parseTaskFile(file);
      if (rows.length === 0) {
        setError(catalogMessage(WEB_ERROR.IMPORT_EMPTY));
        return;
      }

      const result = await importTaskRows(rows, tasks);
      await onImported();

      const summary = `${result.updated} updated, ${result.created} created, ${result.skipped} skipped`;
      if (result.errors.length > 0) {
        setError(`${summary}. ${result.errors.slice(0, 3).join(' ')}`);
      } else {
        setMessage(`Import complete: ${summary}.`);
      }
    } catch (importError) {
      const text =
        importError instanceof Error ? importError.message : 'Import failed.';
      setError(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="task-import-export">
      <Button
        ref={triggerRef}
        iconEnd="chevron-down"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        disabled={busy}
        onClick={() => setMenuOpen((open) => !open)}
      >
        Import / Export
      </Button>

      <Input
        ref={fileInputRef}
        type="file"
        accept=".json,.csv,.md,.markdown,.xlsx,application/json,text/csv,text/markdown,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="task-import-export-input"
        onChange={(event) => void handleImportFile(event)}
      />

      {menuOpen && (
        <Popover
          role="menu"
          label="Import / Export"
          anchor={triggerRef}
          onClose={() => setMenuOpen(false)}
        >
          <p className="arc-menu-group">Export current filter</p>
          {EXPORT_FORMATS.map(({ format, label }) => (
            <MenuRow
              key={format}
              label={label}
              disabled={busy}
              onSelect={() => void handleExport('filtered', format)}
            />
          ))}

          <p className="arc-menu-group">Export all tasks</p>
          {EXPORT_FORMATS.map(({ format, label }) => (
            <MenuRow
              key={format}
              label={label}
              disabled={busy}
              onSelect={() => void handleExport('all', format)}
            />
          ))}

          <p className="arc-menu-group">Import</p>
          <MenuRow label="Import file" disabled={busy} onSelect={handleImportClick} />
        </Popover>
      )}

      {message && <p className="task-import-export-status">{message}</p>}
      {error && <p className="task-import-export-error">{error}</p>}
    </div>
  );
}
