import { Button, IconButton } from 'arc-frontend/react';

export function DiscussionBar({ decided, canAccept, canUndo, copied, readOnly, onAccept, onUndo, onImprove, onPreview, onCopy }: {
  /** One entry per question, true when it has a choice. */
  decided: boolean[];
  canAccept: boolean;
  canUndo: boolean;
  copied: boolean;
  readOnly?: boolean;
  onAccept: () => void;
  onUndo: () => void;
  onImprove: () => void;
  onPreview: () => void;
  onCopy: () => void;
}) {
  const count = decided.filter(Boolean).length;
  return (
    <div className="discussion-bar arc-frame" role="region" aria-label="Your answers">
      <div className="discussion-wrap">
        {/* A page without questions has nothing to count or accept. */}
        {!decided.length ? <span className="discussion-progress" /> : <>
        <div className="discussion-progress">
          <p role="status">{count} of {decided.length} <span className="discussion-wide">decided</span></p>
          <div className="discussion-meter" aria-hidden="true">
            {decided.map((done, i) => <i key={i} data-on={done} />)}
          </div>
        </div>
        {!readOnly && (canUndo ? (
          <Button onClick={onUndo}><span>Undo<span className="discussion-wide"> accept all</span></span></Button>
        ) : (
          <Button aria-disabled={!canAccept} onClick={canAccept ? onAccept : undefined}>
            <span>Accept all<span className="discussion-wide"> recommendations</span></span>
          </Button>
        ))}
        </>}
        {!readOnly && <IconButton icon="sparkles" variant="secondary" label="Improve this page" aria-haspopup="dialog" onClick={onImprove} />}
        <Button icon="eye" aria-haspopup="dialog" onClick={onPreview}>
          <span className="discussion-wide">Preview</span>
        </Button>
        <Button variant="primary" icon={copied ? 'check' : undefined} onClick={onCopy}>
          {copied ? 'Copied' : <span>Copy<span className="discussion-wide"> for the AI</span></span>}
        </Button>
      </div>
    </div>
  );
}
