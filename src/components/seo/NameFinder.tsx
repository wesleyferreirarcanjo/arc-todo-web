import { Button, Field } from 'arc-frontend/react';
import type { Ref } from 'react';

const COPY = {
  find: {
    label: 'What does the business do?',
    placeholder: 'For example, an app that reminds clients about late payments',
    action: 'Find names',
    blank: 'Say what the business does to continue.',
  },
  check: {
    label: 'Which name do you have?',
    placeholder: undefined,
    action: 'Check name',
    blank: 'Enter a name to continue.',
  },
};

export function NameFinder(props: {
  mode?: keyof typeof COPY;
  value: string;
  /** Names are arriving: the button stops them. */
  running?: boolean;
  /** Nothing could be generated: the button asks again. */
  retry?: boolean;
  /** A check is being sent. */
  busy?: boolean;
  primary: boolean;
  /** Set when the last press had nothing to send. */
  invalid: boolean;
  inputRef: Ref<HTMLTextAreaElement>;
  actionRef?: Ref<HTMLButtonElement>;
  onChange(value: string): void;
  onSubmit(): void;
  onStop?(): void;
}) {
  const copy = COPY[props.mode ?? 'find'];
  // No <form>: the button swaps between Stop and submit in place, and keeps the focus.
  return (
    <>
      <div className="seo-finder">
        <Field
          as="textarea"
          className="seo-finder-field"
          label={copy.label}
          ref={props.inputRef}
          rows={1}
          value={props.value}
          placeholder={copy.placeholder}
          aria-invalid={props.invalid || undefined}
          aria-describedby={props.invalid ? 'seo-finder-error' : undefined}
          onChange={(event) => props.onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!props.running && !props.busy) props.onSubmit();
          }}
        />
        <Button
          className="seo-finder-action"
          ref={props.actionRef}
          variant={props.primary ? 'primary' : 'secondary'}
          busy={props.busy}
          onClick={props.running ? props.onStop : props.onSubmit}
        >
          {props.running ? 'Stop' : props.retry ? 'Try again' : copy.action}
        </Button>
      </div>
      {props.invalid && (
        <p id="seo-finder-error" className="seo-finder-error" role="alert">
          {copy.blank}
        </p>
      )}
    </>
  );
}
