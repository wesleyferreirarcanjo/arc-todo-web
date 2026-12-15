import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesignBoard, DesignSystem } from '../../types/designSystem';
import { composeBoard } from '../../lib/designSystem/composeBoard';

interface BoardFrameProps {
  design: DesignSystem;
  board: DesignBoard;
  components: DesignBoard[];
  width: number;
  prototype: boolean;
  title: string;
  /** Called with the document height reported by the board. */
  onHeight?: (height: number) => void;
}

/**
 * Sandboxed board render. `allow-scripts` only: no `allow-same-origin`, so
 * agent-written HTML can never read the user's session.
 */
export function BoardFrame({
  design,
  board,
  components,
  width,
  prototype,
  title,
  onHeight,
}: BoardFrameProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(240);
  const srcDoc = useMemo(
    () => composeBoard(design, board, components, { width, prototype }),
    [design, board, components, width, prototype],
  );

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== ref.current?.contentWindow) return;
      const data = event.data as { type?: string; height?: number } | null;
      if (data?.type !== 'arc-ds-height' || typeof data.height !== 'number') return;
      setHeight(data.height);
      onHeight?.(data.height);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onHeight]);

  return (
    <iframe
      ref={ref}
      className="ds-board-frame"
      title={title}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      style={{ width, height }}
    />
  );
}
