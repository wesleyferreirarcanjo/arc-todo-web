import { Pressable } from 'arc-frontend/react';
import type { NodeInfo } from '../../lib/design/editorReducer';
import type { DesignCommentThread } from '../../types/design';

export interface PinPoint {
  boardId: string | null;
  x: number;
  y: number;
}

/** Page position of a pin: board position plus its offset, so moving a board moves its pins. */
export function pinPosition(
  index: Map<string, NodeInfo>,
  pin: PinPoint,
): { x: number; y: number } {
  const board = pin.boardId ? index.get(pin.boardId) : undefined;
  return { x: (board?.abs.x ?? 0) + pin.x, y: (board?.abs.y ?? 0) + pin.y };
}

interface CommentsLayerProps {
  threads: DesignCommentThread[];
  index: Map<string, NodeInfo>;
  selectedId: string | null;
  draft: PinPoint | null;
  onSelect: (id: string) => void;
}

const label = (t: DesignCommentThread) =>
  `Comment by ${t.author_name ?? 'unknown'}: ${t.body.slice(0, 40)}`;

export function CommentsLayer({ threads, index, selectedId, draft, onSelect }: CommentsLayerProps) {
  return (
    <>
      {threads.map((t) => {
        const at = pinPosition(index, { boardId: t.board_id, x: t.x, y: t.y });
        return (
          <Pressable
            key={t.id}
            className={`design-pin${t.id === selectedId ? ' is-selected' : ''}${t.status === 'resolved' ? ' is-resolved' : ''}`}
            style={{ left: at.x, top: at.y }}
            aria-label={label(t)}
            aria-pressed={t.id === selectedId}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={() => onSelect(t.id)}
          >
            {t.replies.length > 0 ? t.replies.length + 1 : ''}
          </Pressable>
        );
      })}
      {draft && (
        <span
          className="design-pin is-draft"
          style={{ left: pinPosition(index, draft).x, top: pinPosition(index, draft).y }}
          aria-hidden="true"
        />
      )}
    </>
  );
}
