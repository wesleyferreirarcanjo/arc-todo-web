/** The questions and other parts of the idea's page, answered right here. */
import { Link } from 'react-router-dom';
import { Button, Notice } from 'arc-frontend/react';
import type { AnswerInput } from '../../lib/api/discussions';
import type { Idea } from '../../lib/api/ideas';
import { isQuestion, visibleBlocks } from '../../lib/discussions/visible';
import { Block } from '../discussion/DiscussionBlocks';
import { isDrawing } from '../discussion/MainDrawing';
import { useMoreQuestions } from '../discussion/useMoreQuestions';
import type { useDiscussion } from '../discussion/useDiscussion';

interface Props {
  idea: Idea;
  page: ReturnType<typeof useDiscussion>;
  /** The person pressed an option of this question. */
  onPress: (blockId: string) => void;
}

export function IdeaQuestions({ idea, page, onPress }: Props) {
  const { discussion, place, error, unsent, answer, reload } = page;
  const more = useMoreQuestions(discussion);
  const others = idea.links.filter((link) => link.kind === 'discussion');
  if (!discussion || !place) {
    return error ? <Notice tone="danger" title={error} actions={<Button onClick={() => void reload()}>Try again</Button>} /> : null;
  }

  const visible = visibleBlocks(discussion.blocks, discussion.answers);
  const drawing = visible.find(isDrawing);
  const shown = visible.filter((block) => block !== drawing);
  const readOnly = idea.state !== 'open' || discussion.state === 'closed';

  /** What the person marked as not clear on the question page stays. */
  function edit(blockId: string, next: AnswerInput | null) {
    const { unclear, comment } = discussion!.answers[blockId] ?? {};
    const block = discussion!.blocks.find((b) => b.id === blockId);
    if (block && isQuestion(block) && next?.value !== undefined) onPress(blockId);
    answer(blockId, unclear ? { ...(next && { comment }), ...next, unclear } : next);
  }

  return (
    <div className="idea-questions">
      {unsent && (
        <Notice tone="attention" title={unsent === 'offline'
          ? 'You are offline. Your answers are kept on this device and sent later.'
          : 'Your latest answers were not saved. Arc Todo will try again.'} />
      )}
      {shown.map((block) => (
        <section key={block.id} className="discussion discussion-inline discussion-block discussion-in" data-kind={block.kind}>
          <Block block={block} visible={visible} discussion={discussion} place={place} readOnly={readOnly}
            answer={discussion.answers[block.id]} onAnswer={(next) => edit(block.id, next)} />
        </section>
      ))}
      <p className="sr-only" aria-live="polite"><span key={more.at}>{more.text}</span></p>
      {(discussion.blocks.length > 0 || others.length > 0) && (
        <p className="idea-pages">
          {discussion.blocks.length > 0 && (
            <Link className="idea-link" to={`/discuss/${idea.page.id}?org=${place.orgId}&project=${place.projectId}`}>
              Open the question page
            </Link>
          )}
          {others.map((link) => <Link key={link.ref_id} className="idea-link" to={link.url}>{`Question page: ${link.title}`}</Link>)}
        </p>
      )}
    </div>
  );
}
