/** What a screen reader hears when an answer brings questions. */
import { useEffect, useRef, useState } from 'react';
import type { Discussion } from '../../lib/api/discussions';
import { isQuestion, visibleBlocks } from '../../lib/discussions/visible';

/** `at` makes the same words count again. */
export function useMoreQuestions(discussion: Discussion | null) {
  const [more, setMore] = useState({ text: '', at: 0 });
  const seen = useRef<{ all: string[]; shown: string[] }>(undefined);
  const questions = discussion ? visibleBlocks(discussion.blocks, discussion.answers).filter(isQuestion) : [];
  const shownKey = discussion ? questions.map((q) => q.id).join() : undefined;
  useEffect(() => {
    if (!discussion) return;
    const before = seen.current;
    const shown = questions.map((q) => q.id);
    seen.current = { all: discussion.blocks.map((b) => b.id), shown };
    if (!before) return;
    // A question a newer version adds did not appear because of an answer.
    const added = shown.filter((q) => before.all.includes(q) && !before.shown.includes(q)).length;
    if (added) setMore((m) => ({ text: `${added} more question${added > 1 ? 's' : ''}`, at: m.at + 1 }));
    else if (before.shown.some((q) => !shown.includes(q))) setMore((m) => ({ ...m, text: '' }));
    // Only a change of what is shown speaks, not each read of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);
  return more;
}
