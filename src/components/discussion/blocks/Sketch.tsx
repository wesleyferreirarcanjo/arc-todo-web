import { useEffect, useRef, useState } from 'react';
import { IconButton } from 'arc-frontend/react';
import { SKETCH_FIT, SKETCH_STILL, SKETCH_TELL, sketchFaces, sketchStyle } from '../../../lib/discussions/sketch';
import type { BlockOf } from './types';

// Scripts run in an opaque origin (no `allow-same-origin`), and the policy blocks every request.
const policy = (frames: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${frames}style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * The sketch sits in a second frame: `frame-src` of the outer one is checked when the inner one
 * navigates, so a sketch cannot send itself to an address. It is written in the look of the page around it.
 * It is drawn when it comes into view, so a scene that plays once is not over before the person gets there.
 * With `fit` all of it shows in the height it is given; without, the frame takes the height of the drawing.
 * `still` shows the end of its animations and offers no way to play them.
 */
export function SketchFrame({ html, title, className, fit = false, still = false }: {
  html: string; title: string; className: string; fit?: boolean; still?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [style, setStyle] = useState('');
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  const [plays, setPlays] = useState(0);
  const [height, setHeight] = useState<number>();
  const moves = /@keyframes|<animate/i.test(html);
  useEffect(() => {
    const page = frame.current?.closest('.discussion') ?? document.documentElement;
    let stopped = false;
    const read = async () => {
      const now = getComputedStyle(page);
      const token = (name: string) => now.getPropertyValue(name);
      const faces = await sketchFaces(`${token('--font-display')} ${token('--font-body')}`);
      if (!stopped) setStyle(sketchStyle(token, faces));
    };
    void read();
    // The look of the project arrives after the page.
    const watch = new MutationObserver(() => void read());
    watch.observe(page, { attributes: true, attributeFilter: ['style', 'data-theme'] });
    // A drawing inside a normal page follows the light or dark choice of the app.
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { stopped = true; watch.disconnect(); };
  }, []);
  useEffect(() => {
    if (seen || !frame.current) return undefined;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    }, { threshold: 0.4 });
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, [seen]);
  useEffect(() => {
    if (fit) return undefined;
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const tall: unknown = event.data?.sketchHeight;
      // The drawing is not trusted: a wrong number never hides it or fills the page.
      if (typeof tall === 'number' && Number.isFinite(tall)) setHeight(Math.min(Math.max(Math.ceil(tall) + 2, 64), 960));
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [fit]);
  const doc = seen && style ? `${policy("frame-src 'none'; ")}<style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><script>addEventListener('message',(e)=>parent.postMessage(e.data,'*'))</script><iframe sandbox="allow-scripts" title="Sketch content" srcdoc="${attribute(policy('') + style + (fit ? SKETCH_FIT : SKETCH_TELL) + (still ? SKETCH_STILL : '') + html)}"></iframe>` : '';
  return (
    <>
      {/* A new frame for each content: one that changes its content adds a step to the Back button. */}
      <iframe key={`${plays} ${doc}`} ref={frame} className={className} title={title} sandbox="allow-scripts" style={{ height }}
        srcDoc={doc} />
      {moves && !still && (
        <IconButton className="sketch-again" size="sm" icon="play" variant="secondary" label={`Play again: ${title}`} onClick={() => setPlays((n) => n + 1)} />
      )}
    </>
  );
}

export function Sketch({ block }: { block: BlockOf<'sketch'> }) {
  return <div className="sketch-box"><SketchFrame className="discussion-sketch" title={block.title ?? 'Sketch'} html={block.html} /></div>;
}
