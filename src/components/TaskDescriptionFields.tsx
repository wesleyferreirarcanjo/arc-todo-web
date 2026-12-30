import { Field } from 'arc-frontend/react';
import { noHumanReview } from '../lib/tasks/assisted';
import type { TaskDescriptionFormState } from '../lib/tasks/taskDescriptions';

interface TaskDescriptionFieldsProps {
  values: TaskDescriptionFormState;
  onChange: <K extends keyof TaskDescriptionFormState>(
    field: K,
    value: TaskDescriptionFormState[K],
  ) => void;
  compact?: boolean;
  /** When false, hide plan/code + test (AI-filled). Default true for edit flows. */
  showAiFields?: boolean;
  reviewMode?: 'assisted' | 'classic';
}

export function TaskDescriptionFields({
  values,
  onChange,
  compact = false,
  showAiFields = true,
  reviewMode = 'classic',
}: TaskDescriptionFieldsProps) {
  const businessRows = compact ? 3 : 4;
  const planRows = compact ? 4 : 6;
  const testRows = compact ? 3 : 4;
  const waived = reviewMode === 'assisted' && values.testDescription.trim() === noHumanReview;

  return (
    <>
      <Field
        as="textarea"
        label="Business description"
        hint="Why the work matters, scope, constraints, and acceptance criteria."
        value={values.businessDescription}
        onChange={(event) => onChange('businessDescription', event.target.value)}
        placeholder="Product intent and acceptance criteria"
        rows={businessRows}
      />

      {showAiFields && (
        <>
          <Field
            as="textarea"
            label="Plan / code description"
            hint="How to implement the work: affected areas, execution order, and constraints."
            value={values.planCodeDescription}
            onChange={(event) => onChange('planCodeDescription', event.target.value)}
            placeholder="Technical execution plan for agents or developers"
            rows={planRows}
          />

          <Field
            as="textarea"
            label="Test description"
            hint={waived ? 'No human review required. Enter checks here to request review.' :
              'How to verify the work during Dev Test, QA Test, and final checks.'}
            value={waived ? '' : values.testDescription}
            onChange={(event) => onChange('testDescription', event.target.value)}
            placeholder="Automated checks and manual QA expectations"
            rows={testRows}
          />
        </>
      )}
    </>
  );
}
