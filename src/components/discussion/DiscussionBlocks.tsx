import { Badge, Icon } from 'arc-frontend/react';
import type { Answer, Discussion, DiscussionBlock, DiscussionPlace, When } from '../../lib/api/discussions';
import { activeOptions, isDecided, isQuestion, matches } from '../../lib/discussions/visible';
import { Amount } from './blocks/Amount';
import { Choice } from './blocks/Choice';
import { Flow } from './blocks/Flow';
import { Lanes } from './blocks/Lanes';
import { Note } from './blocks/Note';
import { Picture } from './blocks/Picture';
import { Several } from './blocks/Several';
import { Sketch } from './blocks/Sketch';
import { Steps } from './blocks/Steps';
import { Table } from './blocks/Table';
import { Text } from './blocks/Text';
import type { AnswerProps } from './blocks/types';

/** What a part is called where its "Not clear" button is read aloud. */
export const nameOf = (b: DiscussionBlock) =>
  (isQuestion(b) && b.question) || b.title || (b.kind === 'text' ? b.text.slice(0, 60) : 'This part');

/** Every `when` of a drawing, one entry for each part that has it. */
export function conditions(block: DiscussionBlock): When[] {
  const parts: { when?: When }[] = block.kind === 'flow' ? [...block.nodes, ...block.edges]
    : block.kind === 'lanes' ? [...block.lanes, ...block.lanes.flatMap((l) => l.items), ...(block.summary ?? [])]
    : [];
  return parts.flatMap((p) => (p.when ? [p.when] : []));
}

/** Says above a question whether the person answered it. */
function QuestionState({ answer }: { answer?: Answer }) {
  const [tone, icon, text] = isDecided(answer) ? (['success', 'check', 'Answered'] as const)
    : answer?.unclear ? (['warning', 'question', 'Not clear'] as const)
    : answer?.stale ? (['warning', 'retry', 'Changed, look again'] as const)
    : (['attention', 'question', 'To answer'] as const);
  return <p key={text} className="question-state"><Badge tone={tone}><Icon name={icon} />{text}</Badge></p>;
}

export function Block({ block, visible, discussion, place, ...answering }: {
  block: DiscussionBlock; visible: DiscussionBlock[]; discussion: Discussion; place: DiscussionPlace;
} & AnswerProps) {
  const title = block.title && <h2>{block.title}</h2>;
  const state = isQuestion(block) && <QuestionState answer={answering.answer} />;
  switch (block.kind) {
    case 'text': return <>{title}<Text block={block} /></>;
    case 'steps': return <Steps block={block} {...answering} />;
    case 'choice':
    case 'compare': {
      const heading = block.title !== block.question && block.question ? title : null;
      return <>{state}{heading}<Choice block={block} place={place} {...answering} /></>;
    }
    case 'several':
    case 'amount': {
      const heading = block.title !== block.question && title;
      if (block.kind === 'several') return <>{state}{heading}<Several block={block} place={place} {...answering} /></>;
      const ids = new Set(visible.map((b) => b.id));
      const results = block.results?.filter((r) => matches(r.when, ids, discussion.answers));
      return <>{state}{heading}<Amount block={{ ...block, results }} {...answering} /></>;
    }
    case 'flow':
    case 'lanes': {
      const active = activeOptions(visible, discussion.answers);
      const open = conditions(block).flatMap(Object.keys)
        .some((key) => discussion.answers[key]?.value === undefined && active[key]);
      return (
        <>
          {title}
          {block.kind === 'flow' ? <Flow block={block} active={active} /> : <Lanes block={block} active={active} />}
          {open && <p className="discussion-quiet">Showing the recommended choice</p>}
        </>
      );
    }
    case 'table': return <>{title}<Table block={block} /></>;
    case 'picture': return <>{title}<Picture block={block} place={place} taskIds={discussion.task_ids} /></>;
    case 'sketch': return <>{title}<Sketch block={block} /></>;
    case 'note': return <Note block={block} {...answering} />;
    default: {
      const unknown = block as { title?: string };
      return (
        <>
          <h2>{unknown.title ?? 'New part'}</h2>
          <p className="discussion-quiet">This part needs a newer version</p>
        </>
      );
    }
  }
}
