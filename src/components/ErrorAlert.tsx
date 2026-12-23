import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Notice } from 'arc-frontend/react';

function parts(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? parts(child.props.children)
      : [child],
  );
}

/** Text is the message. Buttons beside it become the notice's actions. */
export function ErrorAlert({ children, code }: { children: ReactNode; code?: string }) {
  const all = parts(children);
  if (!all.length) return null;
  const message = all.filter((part) => !isValidElement(part)).join('').trim();
  const actions = all.filter(isValidElement);
  return (
    <Notice
      tone="danger"
      title={message}
      actions={actions.length ? actions : undefined}
      data-error-code={code}
    />
  );
}
