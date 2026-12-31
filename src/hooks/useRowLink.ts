import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';

/** Props that make a `ListRow` a real link which the router follows. */
export function useRowLink() {
  const navigate = useNavigate();
  return (to: string) => ({
    href: to,
    onClick: (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      navigate(to);
    },
  });
}
