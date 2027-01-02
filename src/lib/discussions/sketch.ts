/** A drawing of a discussion page runs in a closed frame, so it gets the project's look written into it. */

const NAMES: [string, string, string][] = [
  ['--page', '--bg-page', '#0c1018'], ['--surface', '--bg-panel', '#141a2b'], ['--control', '--bg-control', '#1f2940'],
  ['--text', '--text-primary', '#f2f5fb'], ['--soft', '--text-soft', '#c5cede'], ['--muted', '--text-muted', '#93a0b8'],
  ['--line', '--divider', '#2a3450'], ['--accent', '--accent', '#4f6bed'], ['--on-accent', '--accent-contrast', '#ffffff'],
  ['--selected', '--bg-selected', '#22305c'], ['--radius', '--radius-control', '10px'], ['--card-radius', '--radius-md', '14px'],
  ['--title-font', '--font-display', 'Georgia, serif'], ['--text-font', '--font-body', 'system-ui, sans-serif'],
];

const AT_THE_END = '*,*::before,*::after{animation-duration:.01ms!important;animation-delay:0s!important;animation-iteration-count:1!important;animation-fill-mode:both!important;transition:none!important}';

/**
 * Plain parts an AI can use without writing colors: .card .button .chip .row .stack .muted.
 * With less motion asked for, a scene shows its last picture at once.
 */
const PARTS = `*{box-sizing:border-box}
html{scrollbar-width:thin;scrollbar-color:var(--line) transparent}
body{margin:0;padding:16px;background:var(--page);color:var(--text);font:15px/1.45 var(--text-font)}
h1,h2,h3,p{margin:0}h1,h2,h3{font-family:var(--title-font);line-height:1.2}h1{font-size:22px}h2{font-size:19px}h3{font-size:16px}
.card{padding:14px;border:1px solid var(--line);border-radius:var(--card-radius);background:var(--surface)}
.button{display:inline-block;padding:10px 16px;border-radius:var(--radius);background:var(--accent);color:var(--on-accent);font-weight:600;text-align:center}
.button.quiet{background:var(--control);color:var(--text)}
.chip{display:inline-block;padding:3px 10px;border-radius:999px;background:var(--selected);color:var(--text);font-size:13px;white-space:nowrap}
.row{display:flex;align-items:center;gap:10px}.row>.chip,.row>.button{flex:none}.stack{display:grid;gap:10px}.muted{color:var(--muted);font-size:13px}
@media (prefers-reduced-motion:reduce){${AT_THE_END}}`;

/** `read` gives the value of a token where the drawing sits. */
export function sketchStyle(read: (token: string) => string, faces = ''): string {
  // A value never closes the style element it is written into.
  const root = NAMES.map(([name, token, other]) => `${name}:${(read(token).trim() || other).replace(/[<;{}]/g, '')}`).join(';');
  return `<style>${faces}:root{${root}}${PARTS}</style>`;
}

/**
 * The picture of an option: laid out at least 300 px wide, then made smaller until all of it shows. Never scrolls.
 * ponytail: stops at half size, so a drawing far too tall is cut at the bottom.
 */
export const SKETCH_FIT = `<style>html{height:100%;overflow:hidden;display:grid;align-content:safe center;background:var(--page)}</style>
<script>{const fit=()=>{const b=document.body,z=Math.min(1,innerWidth/300);b.style.zoom=z;const h=b.getBoundingClientRect().height;if(h>innerHeight)b.style.zoom=Math.max(.5,z*innerHeight/h)};
addEventListener('DOMContentLoaded',()=>{fit();document.fonts.ready.then(fit)});addEventListener('resize',fit)}</script>`;

/** A still picture for a card: every animation stands at its end. Movement a script of the drawing makes goes on. */
export const SKETCH_STILL = `<style>${AT_THE_END}</style>
<script>addEventListener('DOMContentLoaded',()=>{for(const s of document.querySelectorAll('svg')){s.setCurrentTime(1e4);s.pauseAnimations()}})</script>`;

/** A drawing of its own says how tall it is. Only a new width asks again, so one sized by its frame cannot grow forever. */
export const SKETCH_TELL = `<script>{let w=0;const tell=()=>{w=innerWidth;parent.postMessage({sketchHeight:document.body.getBoundingClientRect().height},'*')};
addEventListener('DOMContentLoaded',()=>{tell();document.fonts.ready.then(tell)});addEventListener('resize',()=>{if(innerWidth!==w)tell()})}</script>`;

const asData = (blob: Blob) => new Promise<string>((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.onerror = () => fail(reader.error ?? new Error('The font could not be read'));
  reader.readAsDataURL(blob);
});

const kept = new Map<string, Promise<string>>();

/**
 * The fonts of this app as text, for a frame that may load nothing.
 * ponytail: only basic Latin of the app's own faces; a font uploaded to the design shows as the next in its list.
 */
export function sketchFaces(families: string): Promise<string> {
  const known = kept.get(families);
  if (known) return known;
  const wanted: { rule: CSSFontFaceRule; url: string }[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // A sheet of another site, such as one an extension adds.
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '');
      const range = rule.style.getPropertyValue('unicode-range');
      const source = /url\(["']?([^"')]+)/.exec(rule.style.getPropertyValue('src'))?.[1];
      if (!source || !families.includes(family) || rule.style.getPropertyValue('font-style') === 'italic') continue;
      if (range && !/U\+0+(-|,|$)|U\+0-/i.test(range)) continue;
      wanted.push({ rule, url: new URL(source, sheet.href ?? document.baseURI).href });
    }
  }
  const made = Promise.all(wanted.map(async ({ rule, url }) => {
    const data = await asData(await (await fetch(url)).blob());
    const family = rule.style.getPropertyValue('font-family');
    return `@font-face{font-family:${family};font-weight:${rule.style.getPropertyValue('font-weight') || '400'};src:url(${data})}`;
  })).then((list) => list.join(''), (error: unknown) => {
    console.error('The fonts of a drawing could not be loaded', error);
    return '';
  });
  kept.set(families, made);
  return made;
}
