import { Button } from 'arc-frontend/react';

interface BoardColumnShowMoreProps {
  hiddenCount: number;
  onShowMore: () => void;
}

export function BoardColumnShowMore({
  hiddenCount,
  onShowMore,
}: BoardColumnShowMoreProps) {
  if (hiddenCount <= 0) {
    return null;
  }

  return (
    <Button
      variant="quiet"
      size="sm"
      className="board-column-show-more"
      onClick={(event) => {
        event.stopPropagation();
        onShowMore();
      }}
    >
      Show {hiddenCount} more
    </Button>
  );
}
