import type { CodingMetadataFormState, TaskCategory } from '../lib/tasks/taskCategory';
import {
  DEFAULT_TASK_CATEGORY,
  TASK_CATEGORIES,
  TASK_CATEGORY_LABELS,
} from '../lib/tasks/taskCategory';
import { Field, Select } from 'arc-frontend/react';

interface CategorySelectProps {
  category: TaskCategory;
  onCategoryChange: (category: TaskCategory) => void;
}

export function CategorySelect({ category, onCategoryChange }: CategorySelectProps) {
  return (
    <Select
      label="Category"
      value={category}
      onSelect={(nextCategory) => onCategoryChange(nextCategory as TaskCategory)}
      options={TASK_CATEGORIES.map((value) => ({
        value,
        label: TASK_CATEGORY_LABELS[value],
      }))}
    />
  );
}

interface TaskCategoryFormFieldsProps {
  category: TaskCategory;
  onCategoryChange: (category: TaskCategory) => void;
  coding: CodingMetadataFormState;
  onCodingChange: (field: keyof CodingMetadataFormState, value: string) => void;
  showCategorySelect?: boolean;
}

export function TaskCategoryFormFields({
  category,
  onCategoryChange,
  coding,
  onCodingChange,
  showCategorySelect = true,
}: TaskCategoryFormFieldsProps) {
  return (
    <>
      {showCategorySelect && (
        <CategorySelect category={category} onCategoryChange={onCategoryChange} />
      )}

      {category === 'coding' && (
        <fieldset className="task-coding-metadata-fields">
          <legend>Code metadata</legend>

          <Field
            label="Repository URL"
            type="url"
            value={coding.repositoryUrl}
            onChange={(event) => onCodingChange('repositoryUrl', event.target.value)}
            placeholder="https://github.com/org/repo"
          />

          <Field
            label="Branch"
            type="text"
            value={coding.branch}
            onChange={(event) => onCodingChange('branch', event.target.value)}
            placeholder="main"
          />

          <Field
            label="Commits"
            type="text"
            value={coding.commits}
            onChange={(event) => onCodingChange('commits', event.target.value)}
            placeholder="abc123, def456"
          />

          <Field
            label="Pull request URL"
            type="url"
            value={coding.pullRequestUrl}
            onChange={(event) => onCodingChange('pullRequestUrl', event.target.value)}
            placeholder="https://github.com/org/repo/pull/1"
          />

          <Field
            label="Deployment URL"
            type="url"
            value={coding.deploymentUrl}
            onChange={(event) => onCodingChange('deploymentUrl', event.target.value)}
            placeholder="https://app.example.com"
          />

          <Field
            as="textarea"
            label="Implementation notes"
            value={coding.implementationNotes}
            onChange={(event) =>
              onCodingChange('implementationNotes', event.target.value)
            }
            rows={3}
            placeholder="Optional engineering notes"
          />
        </fieldset>
      )}
    </>
  );
}

export { DEFAULT_TASK_CATEGORY };
