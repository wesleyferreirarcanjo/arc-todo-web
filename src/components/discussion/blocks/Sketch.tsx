import type { BlockOf } from './types';

// Scripts run in an opaque origin (no `allow-same-origin`), and the policy blocks every request.
const POLICY = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:">';

export function Sketch({ block }: { block: BlockOf<'sketch'> }) {
  return (
    <iframe className="discussion-sketch" title={block.title ?? 'Sketch'} sandbox="allow-scripts"
      srcDoc={POLICY + block.html} />
  );
}
