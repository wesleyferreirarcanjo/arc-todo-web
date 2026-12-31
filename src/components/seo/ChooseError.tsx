import { Notice } from 'arc-frontend/react';
import { Link } from 'react-router-dom';
import type { ChooseError as Refusal } from '../../hooks/useNameSearch';

/** Why a choice was not saved. A vote leader is overruled in Names, with a reason. */
export function ChooseError(props: { error: Refusal | null; sessionId: string }) {
  if (!props.error) return null;
  return (
    <Notice
      tone="danger"
      title={props.error.message}
      actions={
        props.error.needsReason ? (
          <Link className="text-link" to={`/names/${props.sessionId}`}>
            Choose in Names
          </Link>
        ) : undefined
      }
    />
  );
}
