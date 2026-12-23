import { Button } from 'arc-frontend/react';

export function ReactionControls(props: {
  canUndo: boolean;
  disabled?: boolean;
  onUndo: () => void;
  onPass: () => void;
  onLike: () => void;
  onLove: () => void;
}) {
  return (
    <div className="names-reaction-controls">
      <Button variant="quiet" disabled={!props.canUndo || props.disabled} onClick={props.onUndo}>
        Undo
      </Button>
      <Button disabled={props.disabled} onClick={props.onPass}>
        Pass
      </Button>
      <Button disabled={props.disabled} onClick={props.onLike}>
        Like
      </Button>
      <Button disabled={props.disabled} onClick={props.onLove}>
        Love
      </Button>
    </div>
  );
}
