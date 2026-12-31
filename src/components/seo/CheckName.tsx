import { Notice } from 'arc-frontend/react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  checkNameCandidate,
  createNameSession,
  createNameSessionBasics,
  fetchNameSession,
} from '../../lib/api/names';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import type { ProjectNameSession } from '../../types/name-session';
import { NameFinder } from './NameFinder';

/** Checks a name the person already has, without asking what the business does. */
export function CheckName(props: {
  onChecked(session: ProjectNameSession, candidateId: string): void;
}) {
  const [name, setName] = useState('');
  const [blank, setBlank] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** The search already made for a name whose check failed. */
  const madeRef = useRef<{ name: string; id: string } | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  async function submit() {
    const text = name.trim().replace(/\s+/g, ' ');
    setBlank(!text);
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (madeRef.current?.name !== text) {
        const created = await createNameSession(createNameSessionBasics(text));
        madeRef.current = { name: text, id: created.id };
      }
      const { id } = madeRef.current;
      const checked = await checkNameCandidate(id, text);
      const session = await fetchNameSession(id);
      if (aliveRef.current) props.onChecked(session, checked.id);
    } catch (err) {
      if (aliveRef.current) setError(userMessage(err, WEB_ERROR.LOAD, { thing: 'that name' }));
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }

  return (
    <>
      <NameFinder
        mode="check"
        value={name}
        busy={busy}
        primary
        invalid={blank}
        inputRef={inputRef}
        onChange={(value) => {
          setName(value);
          if (value.trim()) setBlank(false);
        }}
        onSubmit={() => void submit()}
      />
      {error && <Notice tone="danger" title={error} />}
      <Link className="text-link seo-check-link" to="/seo">
        Find names for me
      </Link>
    </>
  );
}
