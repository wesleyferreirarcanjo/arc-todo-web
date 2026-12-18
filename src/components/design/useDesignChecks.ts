import { useCallback, useMemo, useRef, useState } from 'react';
import { inspectDesignBoard } from '../../lib/api/design';
import type { FindingGroup } from '../../lib/design/diagnostics';
import type { DesignNode } from '../../types/design';

export interface CheckGroup {
  boardId: string;
  boardName: string;
  /** Board origin in page coordinates; finding regions are board-relative. */
  x: number;
  y: number;
  findings: FindingGroup[];
}

export type ChecksStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface DesignChecks {
  status: ChecksStatus;
  groups: CheckGroup[];
  total: number;
  run: () => void;
}

const MAX_IN_FLIGHT = 3;

/**
 * Saved-board layout findings for the open page: one inspect call per top-level board, at most
 * three in flight. Nothing runs until `run()`; results are kept in memory per page version.
 */
export function useDesignChecks(
  orgId: string | undefined,
  projectId: string | undefined,
  pageId: string | null,
  /** Top-level nodes of the open page; boards and instances are inspected. */
  nodes: DesignNode[],
  pageVersion: number,
): DesignChecks {
  const boards = useMemo(
    () => nodes.filter((n) => n.type === 'board' || n.type === 'instance').map((n) => ({ id: n.id, name: n.name, x: n.x, y: n.y })),
    [nodes],
  );
  const [cache] = useState(() => new Map<string, CheckGroup[]>());
  const [state, setState] = useState<{ key: string; status: ChecksStatus; groups: CheckGroup[] }>({
    key: '', status: 'idle', groups: [],
  });
  const seq = useRef(0);
  const key = `${pageId}:${pageVersion}`;

  const run = useCallback(() => {
    if (!orgId || !projectId || !pageId) return;
    const token = ++seq.current;
    setState({ key, status: 'loading', groups: [] });
    const out: CheckGroup[] = new Array(boards.length);
    let next = 0;
    const worker = async () => {
      while (next < boards.length) {
        const board = boards[next++];
        const result = await inspectDesignBoard(orgId, projectId, pageId, { board_id: board.id, image: false });
        out[boards.indexOf(board)] = { boardId: board.id, boardName: board.name, x: board.x, y: board.y, findings: result.findings ?? [] };
      }
    };
    Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, boards.length) }, worker)).then(
      () => {
        const groups = out.filter((g) => g.findings.length > 0);
        cache.set(key, groups);
        if (seq.current === token) setState({ key, status: 'ready', groups });
      },
      () => {
        if (seq.current === token) setState({ key, status: 'error', groups: [] });
      },
    );
  }, [orgId, projectId, pageId, boards, key, cache]);

  const cached = cache.get(key);
  const current = state.key === key ? state : { status: cached ? 'ready' as const : 'idle' as const, groups: cached ?? [] };
  const total = current.groups.reduce((sum, g) => sum + g.findings.reduce((n, f) => n + f.count, 0), 0);
  return { status: current.status, groups: current.groups, total, run };
}
