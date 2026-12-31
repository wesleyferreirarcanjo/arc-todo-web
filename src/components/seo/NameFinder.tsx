import { Button, Field } from 'arc-frontend/react';
import type { Ref } from 'react';

export type NameFinderAction = 'find' | 'stop' | 'retry';

const ACTION_LABEL: Record<NameFinderAction, string> = {
  find: 'Find names',
  stop: 'Stop',
  retry: 'Try again',
};

export function NameFinder(props: {
  value: string;
  action: NameFinderAction;
  primary: boolean;
  /** Set when the last press had nothing to search for. */
  invalid: boolean;
  inputRef: Ref<HTMLTextAreaElement>;
  actionRef: Ref<HTMLButtonElement>;
  onChange(value: string): void;
  onSubmit(): void;
  onStop(): void;
}) {
  const running = props.action === 'stop';
  // No <form>: the button swaps between Stop and submit in place, and keeps the focus.
  return (
    <>
      <div className="seo-finder">
        <Field
          as="textarea"
          className="seo-finder-field"
          label="What does the business do?"
          ref={props.inputRef}
          rows={1}
          value={props.value}
          placeholder="For example, an app that reminds clients about late payments"
          aria-invalid={props.invalid || undefined}
          aria-describedby={props.invalid ? 'seo-finder-error' : undefined}
          onChange={(event) => props.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!running) props.onSubmit();
          }}
        />
        <Button
          className="seo-finder-action"
          ref={props.actionRef}
          variant={props.primary ? 'primary' : 'secondary'}
          onClick={running ? props.onStop : props.onSubmit}
        >
          {ACTION_LABEL[props.action]}
        </Button>
      </div>
      {props.invalid && (
        <p id="seo-finder-error" className="seo-finder-error" role="alert">
          Say what the business does to continue.
        </p>
      )}
    </>
  );
}
