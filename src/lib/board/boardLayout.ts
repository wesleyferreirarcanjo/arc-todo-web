// Keep in step with --board-column-min-width (tokens.css) and the .task-board gap in board.css.
export const BOARD_COLUMN_MIN_WIDTH = 200;
export const BOARD_COLUMN_GAP_PX = 14;

export function getFullBoardWidth(columnCount: number): number {
  return (
    BOARD_COLUMN_MIN_WIDTH * columnCount +
    BOARD_COLUMN_GAP_PX * Math.max(0, columnCount - 1)
  );
}
