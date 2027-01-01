import { useEffect, useRef, useState } from 'react';
import { sketchFaces, sketchStyle } from '../../../lib/discussions/sketch';
import type { BlockOf } from './types';

// Scripts run in an opaque origin (no `allow-same-origin`), and the policy blocks every request.
const policy = (frames: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${frames}style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;
const attribute = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * The sketch sits in a second frame: `frame-src` of the outer one is checked when the inner one
 * navigates, so a sketch cannot send itself to an address. It is written in the look of the page around it.
 */
export function SketchFrame({ html, title, className }: { html: string; title: string; className: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [style, setStyle] = useState('');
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
    return () => { stopped = true; watch.disconnect(); };
  }, []);
  return (
    <iframe ref={frame} className={className} title={title} sandbox="allow-scripts"
      srcDoc={style && `${policy("frame-src 'none'; ")}<style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-scripts" title="Sketch content" srcdoc="${attribute(policy('') + style + html)}"></iframe>`} />
  );
}

export function Sketch({ block }: { block: BlockOf<'sketch'> }) {
  return <SketchFrame className="discussion-sketch" title={block.title ?? 'Sketch'} html={block.html} />;
}
