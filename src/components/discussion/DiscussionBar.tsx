import { Button } from 'arc-frontend/react';

export function DiscussionBar({ decided, canAccept, canUndo, copied, readOnly, onAccept, onUndo, onPreview, onCopy }: {
  /** One entry per question, true when it has a choice. */
  decided: boolean[];
  canAccept: boolean;
  canUndo: boolean;
  copied: boolean;
  readOnly?: boolean;
  onAccept: () => void;
  onUndo: () => void;
  onPreview: () => void;
  onCopy: () => void;
}) {
  const count = decided.filter(Boolean).length;
  return (
    <div className="discussion-bar arc-frame" role="region" aria-label="Your answers">
      <div className="discussion-wrap">
        <div className="discussion-progress">
          <p role="status">{count} of {decided.length} <span className="discussion-wide">decided</span></p>
          <div className="discussion-meter" aria-hidden="true">
            {decided.map((done, i) => <i key={i} data-on={done} />)}
          </div>
        </div>
        {!readOnly && (canUndo ? (
          <Button onClick={onUndo}>Undo<span className="discussion-wide"> accept all</span></Button>
        ) : (
          <Button aria-disabled={!canAccept} onClick={canAccept ? onAccept : undefined}>
            Accept all<span className="discussion-wide"> recommendations</span>
          </Button>
        ))}
        <Button icon="eye" aria-haspopup="dialog" onClick={onPreview}>
          <span className="discussion-wide">Preview</span>
        </Button>
        <Button variant="primary" icon={copied ? 'check' : undefined} onClick={onCopy}>
          {copied ? 'Copied' : 'Copy for the AI'}
        </Button>
      </div>
    </div>
  );
}
