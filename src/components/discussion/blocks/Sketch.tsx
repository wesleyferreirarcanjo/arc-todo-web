import type { BlockOf } from './types';

// Scripts run in an opaque origin (no `allow-same-origin`), and the policy blocks every request.
const policy = (frames: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${frames}style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * The sketch sits in a second frame: `frame-src` of the outer one is checked when the inner one
 * navigates, so a sketch cannot send itself to an address.
 */
export function Sketch({ block }: { block: BlockOf<'sketch'> }) {
  const inner = policy('') + block.html;
  return (
    <iframe className="discussion-sketch" title={block.title ?? 'Sketch'} sandbox="allow-scripts"
      srcDoc={`${policy("frame-src 'none'; ")}<style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-scripts" title="Sketch content" srcdoc="${attribute(inner)}"></iframe>`} />
  );
}
