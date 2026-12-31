import { useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, Notice, Textarea } from 'arc-frontend/react';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';

/** One name for each line; blank lines are left out. */
export const featureNames = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

/** The first name that is taken, or written twice. */
export function repeatedName(names: string[], taken: string[]): string | null {
  const seen = new Set(taken.map((name) => name.toLowerCase()));
  for (const name of names) {
    if (seen.has(name.toLowerCase())) return name;
    seen.add(name.toLowerCase());
  }
  return null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Names of the features that already have goals. */
  taken: string[];
  onAdd: (names: string[]) => Promise<void>;
}

export function AddFeaturesDialog({ open, onClose, taken, onAdd }: Props) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText('');
    setError('');
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const names = featureNames(text);
    const repeated = repeatedName(names, taken);
    if (!names.length) return setError('Write a name first');
    if (repeated) return setError(`"${repeated}" is already a feature`);
    setSaving(true);
    try {
      await onAdd(names);
      onClose();
    } catch (failure) {
      console.error('Could not add features', failure);
      setError(userMessage(failure, WEB_ERROR.CREATE, { thing: 'the features' }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Add features">
      <form className="plan-add" onSubmit={submit}>
        <label>
          One feature on each line
          <Textarea
            rows={5}
            autoFocus
            value={text}
            aria-invalid={!!error}
            onChange={(e) => {
              setText(e.target.value);
              setError('');
            }}
          />
        </label>
        {error ? <Notice tone="danger" title={error} /> : null}
        <div className="plan-add-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" icon="plus" disabled={saving}>
            Add features
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
