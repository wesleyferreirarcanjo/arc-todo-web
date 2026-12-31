import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MobileQuickCreateScope } from '../components/MobileQuickCreateSheet';
import type { StatusColumn } from '../lib/tasks/taskStatus';
import type { TaskStatus } from '../types/todo';

export interface BoardMobileShellActions {
  onCreated: () => Promise<void>;
  scope?: MobileQuickCreateScope;
  openFilters: () => void;
}

/** Status tabs hosted in the Bottom App Bar (mobile tabbed board only). */
export interface BoardMobileStatusTabs {
  columns: StatusColumn[];
  activeStatus: TaskStatus;
  counts: Partial<Record<TaskStatus, number>>;
  onChange: (status: TaskStatus) => void;
}

/** Labeled mode tabs in the same Bottom App Bar (Names session, not board status). */
export interface MobileShellModeTabs {
  /** `guide` is the `data-guide` mark of one tab (the goals guide points at it). */
  items: { id: string; label: string; count?: number; guide?: string }[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}

interface BoardMobileShellContextValue {
  actions: BoardMobileShellActions | null;
  registerActions: (actions: BoardMobileShellActions | null) => void;
  statusTabs: BoardMobileStatusTabs | null;
  registerStatusTabs: (tabs: BoardMobileStatusTabs | null) => void;
  modeTabs: MobileShellModeTabs | null;
  registerModeTabs: (tabs: MobileShellModeTabs | null) => void;
}

const BoardMobileShellContext = createContext<BoardMobileShellContextValue | null>(
  null,
);

export function BoardMobileShellProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<BoardMobileShellActions | null>(null);
  const [statusTabs, setStatusTabs] = useState<BoardMobileStatusTabs | null>(null);
  const [modeTabs, setModeTabs] = useState<MobileShellModeTabs | null>(null);

  const registerActions = useCallback((next: BoardMobileShellActions | null) => {
    setActions(next);
  }, []);

  const registerStatusTabs = useCallback((next: BoardMobileStatusTabs | null) => {
    setStatusTabs(next);
  }, []);

  const registerModeTabs = useCallback((next: MobileShellModeTabs | null) => {
    setModeTabs(next);
  }, []);

  const value = useMemo(
    () => ({
      actions,
      registerActions,
      statusTabs,
      registerStatusTabs,
      modeTabs,
      registerModeTabs,
    }),
    [
      actions,
      registerActions,
      statusTabs,
      registerStatusTabs,
      modeTabs,
      registerModeTabs,
    ],
  );

  return (
    <BoardMobileShellContext.Provider value={value}>
      {children}
    </BoardMobileShellContext.Provider>
  );
}

export function useBoardMobileShell() {
  const ctx = useContext(BoardMobileShellContext);
  if (!ctx) {
    throw new Error('useBoardMobileShell must be used within BoardMobileShellProvider');
  }
  return ctx;
}

/** Board page registers create/filter hooks for the shell FAB. */
export function useRegisterBoardMobileActions(
  actions: BoardMobileShellActions | null,
) {
  const { registerActions } = useBoardMobileShell();
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const hasActions = Boolean(actions);
  const scopeOrg = actions?.scope?.organizationId;
  const scopeProject = actions?.scope?.projectId;

  useEffect(() => {
    if (!hasActions) {
      registerActions(null);
      return () => registerActions(null);
    }

    registerActions({
      onCreated: () => actionsRef.current!.onCreated(),
      openFilters: () => actionsRef.current!.openFilters(),
      scope:
        scopeOrg && scopeProject
          ? { organizationId: scopeOrg, projectId: scopeProject }
          : undefined,
    });

    return () => registerActions(null);
    // callbacks may be new every render; actionsRef always calls the latest.
  }, [hasActions, scopeOrg, scopeProject, registerActions]);
}

/** Tabbed board registers status steps for the Bottom App Bar toolbar. */
export function useRegisterBoardMobileStatusTabs(
  tabs: BoardMobileStatusTabs | null,
) {
  const { registerStatusTabs } = useBoardMobileShell();
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const activeStatus = tabs?.activeStatus;
  const columnsKey = tabs?.columns.map((c) => c.status + ':' + c.label).join(',') ?? '';
  const countsKey = tabs
    ? tabs.columns.map((c) => `${c.status}:${tabs.counts[c.status] ?? 0}`).join(',')
    : '';

  const hasTabs = Boolean(tabs);

  useEffect(() => {
    if (!hasTabs || !activeStatus) {
      registerStatusTabs(null);
      return () => registerStatusTabs(null);
    }

    registerStatusTabs({
      columns: tabsRef.current!.columns,
      activeStatus,
      counts: tabsRef.current!.counts,
      onChange: (status) => tabsRef.current!.onChange(status),
    });

    return () => registerStatusTabs(null);
    // tabs object identity changes every render; use stable keys above.
  }, [activeStatus, columnsKey, countsKey, registerStatusTabs, hasTabs]);
}

/** Names session (and later hosts) register labeled mode tabs for the Bottom App Bar. */
export function useRegisterMobileShellModeTabs(
  tabs: MobileShellModeTabs | null,
) {
  const { registerModeTabs } = useBoardMobileShell();
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const activeId = tabs?.activeId;
  const enabled = Boolean(tabs && activeId);
  const itemsKey =
    tabs?.items
      .map((item) => `${item.id}:${item.label}:${item.count ?? ''}`)
      .join(',') ?? '';

  useEffect(() => {
    if (!enabled) {
      registerModeTabs(null);
      return () => registerModeTabs(null);
    }

    registerModeTabs({
      items: tabsRef.current!.items,
      activeId: tabsRef.current!.activeId,
      onChange: (id) => tabsRef.current!.onChange(id),
      ariaLabel: tabsRef.current!.ariaLabel,
    });

    return () => registerModeTabs(null);
    // tabs object identity changes every render; use stable keys above.
  }, [activeId, enabled, itemsKey, registerModeTabs]);
}
