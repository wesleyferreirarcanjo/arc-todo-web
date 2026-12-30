import { useContext } from 'react';
import { VerificationBoards } from './BoardVerification';
import { Button, Field, Select } from 'arc-frontend/react';
import type { BoardQuickFilter } from '../lib/tasks/taskQuickFilter';
import {
  TASK_SORT_DIRECTION_OPTIONS,
  TASK_SORT_FIELD_OPTIONS,
  type TaskSortDirection,
  type TaskSortField,
} from '../lib/tasks/taskSort';
import type { Organization } from '../types/organization';
import type { Project } from '../types/project';
import type { TaskCriticity, TaskStatus, TaskWithContext } from '../types/todo';
import type { ListTasksQuery } from '../types/todo';
import { BoardColumnVisibilityMenu } from './BoardColumnVisibilityMenu';
import { BoardQuickFilterChips } from './BoardQuickFilterChips';
import { TaskImportExportMenu } from './TaskImportExportMenu';

const PRIORITY_FILTER_OPTIONS: { value: TaskCriticity | ''; label: string }[] = [
  { value: '', label: 'All priorities' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

export interface BoardFiltersControlsProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  priorityFilter: TaskCriticity | '';
  onPriorityFilterChange: (value: TaskCriticity | '') => void;
  sortField: TaskSortField;
  onSortFieldChange: (value: string) => void;
  sortDirection: TaskSortDirection;
  onSortDirectionChange: (value: string) => void;
  organizationId: string | null;
  projectId: string | null;
  organizations: Organization[];
  projects: Project[];
  onOrganizationChange: (value: string) => void;
  onProjectChange: (value: string) => void;
  quickFilter: BoardQuickFilter;
  onQuickFilterChange: (value: BoardQuickFilter) => void;
  hasFilters: boolean;
  onClearFocus: () => void;
  hiddenColumns: TaskStatus[];
  onHiddenColumnsChange: (columns: TaskStatus[]) => void;
  tasks: TaskWithContext[];
  query: ListTasksQuery;
  onImported: () => Promise<void>;
  /** Page-level chip row owns All / My Tasks / Due Today / Overdue. */
  showQuickFilters?: boolean;
}

export function BoardFiltersControls({
  searchQuery,
  onSearchQueryChange,
  priorityFilter,
  onPriorityFilterChange,
  sortField,
  onSortFieldChange,
  sortDirection,
  onSortDirectionChange,
  organizationId,
  projectId,
  organizations,
  projects,
  onOrganizationChange,
  onProjectChange,
  quickFilter,
  onQuickFilterChange,
  hasFilters,
  onClearFocus,
  hiddenColumns,
  onHiddenColumnsChange,
  tasks,
  query,
  onImported,
  showQuickFilters = true,
}: BoardFiltersControlsProps) {
  const board = useContext(VerificationBoards)[projectId ?? ''];
  return (
    <>
      <Field
        className="board-filter-field board-filter-search"
        label="Title / ID"
        type="search"
        value={searchQuery}
        onChange={(event) => onSearchQueryChange(event.target.value)}
        placeholder="Filter by title or ID"
        aria-label="Filter tasks by title or ID"
      />

      <Select
        className="board-filter-field"
        label="Priority"
        value={priorityFilter}
        placeholder="All priorities"
        onSelect={(value) => onPriorityFilterChange(value as TaskCriticity | '')}
        options={PRIORITY_FILTER_OPTIONS}
      />

      <Select
        className="board-filter-field"
        label="Sort by"
        value={sortField}
        onSelect={onSortFieldChange}
        options={TASK_SORT_FIELD_OPTIONS}
      />

      <Select
        className="board-filter-field"
        label="Order"
        value={sortDirection}
        onSelect={onSortDirectionChange}
        options={TASK_SORT_DIRECTION_OPTIONS}
      />

      <Select
        className="board-filter-field"
        label="Organization"
        value={organizationId ?? ''}
        placeholder="All organizations"
        onSelect={onOrganizationChange}
        options={[
          { value: '', label: 'All organizations' },
          ...organizations.map((organization) => ({
            value: organization.id,
            label: organization.name,
          })),
        ]}
      />

      <Select
        className="board-filter-field"
        label="Project"
        value={projectId ?? ''}
        placeholder="All projects"
        disabled={!organizationId}
        onSelect={onProjectChange}
        options={[
          { value: '', label: 'All projects' },
          ...projects.map((project) => ({
            value: project.id,
            label: project.name,
          })),
        ]}
      />

      {showQuickFilters ? (
        <BoardQuickFilterChips
          value={quickFilter}
          onChange={onQuickFilterChange}
        />
      ) : null}

      {hasFilters ? (
        <Button
          className="board-filter-clear"
          onClick={onClearFocus}
        >
          Clear focus
        </Button>
      ) : null}

      <div className="board-filter-actions">
        <BoardColumnVisibilityMenu
          assisted={!!organizationId && board?.assistedOrg === organizationId}
          hiddenColumns={hiddenColumns}
          onChange={onHiddenColumnsChange}
        />
        <TaskImportExportMenu
          tasks={tasks}
          query={query}
          onImported={onImported}
        />
      </div>
    </>
  );
}
