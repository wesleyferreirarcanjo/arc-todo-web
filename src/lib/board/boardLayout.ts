// Keep in step with .task-board --board-column-min-width / gap in board.css.
export const BOARD_COLUMN_MIN_WIDTH = 200;
export const BOARD_COLUMN_GAP_PX = 14;

export function getFullBoardWidth(columnCount: number): number {
  return (
    BOARD_COLUMN_MIN_WIDTH * columnCount +
    BOARD_COLUMN_GAP_PX * Math.max(0, columnCount - 1)
  );
}
