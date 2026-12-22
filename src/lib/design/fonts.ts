import { useEffect, useState } from 'react';
import type { DesignFont } from '../../types/design';
import { fetchDesignAssetUrl } from '../api/design';
import { designFamily } from './nodeDefaults';

/** Adds the faces under the design's own names, so a project's font never restyles this app. */
export async function addDesignFonts(fonts: (Omit<DesignFont, 'id' | 'mime'> & { src: string })[]): Promise<FontFace[]> {
  const faces = fonts.map((f) => new FontFace(designFamily(f.family), `url(${f.src})`, {
    weight: f.weight,
    style: f.style,
    ...(f.unicode_range ? { unicodeRange: f.unicode_range } : {}),
  }));
  const loaded = await Promise.allSettled(faces.map((f) => f.load()));
  const good = faces.filter((_, i) => loaded[i].status === 'fulfilled');
  good.forEach((f) => document.fonts.add(f));
  return good;
}

/**
 * Loads the project's fonts. False until they are in: the editor saves measured text sizes, and
 * sizes taken with a stand-in font would be wrong.
 */
// ponytail: loads every font of the design; limit it to the used families if a design ever holds many.
export function useDesignFonts(orgId?: string, projectId?: string, fonts: DesignFont[] = []): boolean {
  const key = fonts.map((f) => f.id).join();
  const [loaded, setLoaded] = useState('');
  useEffect(() => {
    if (!orgId || !projectId || !key) return undefined;
    let stopped = false;
    let faces: FontFace[] = [];
    void Promise.allSettled(fonts.map(async (f) => ({ ...f, src: await fetchDesignAssetUrl(orgId, projectId, f.id) })))
      .then((got) => (stopped ? [] : addDesignFonts(got.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])))))
      .then((added) => {
        faces = added;
        if (stopped) faces.forEach((f) => document.fonts.delete(f));
        else setLoaded(key);
      });
    return () => {
      stopped = true;
      faces.forEach((f) => document.fonts.delete(f));
    };
    // `key` stands for `fonts`, which may be a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, projectId, key]);
  return loaded === key;
}

/** Family, weight and style from a font file's name, such as Inter-SemiBoldItalic.woff2. */
export function fontFromFileName(name: string): { family: string; weight: string; style: 'normal' | 'italic' } {
  const base = name.replace(/\.[^.]+$/, '');
  const [, stem, rest = ''] = /^(.*?)(?:[-_ ]((?:variable|vf|thin|extra|ultra|light|regular|book|medium|semi|demi|bold|black|heavy|italic|oblique|roman|[1-9]00).*))?$/i.exec(base)!;
  const s = rest.toLowerCase().replace(/[-_ ]/g, '');
  const names: [RegExp, string][] = [
    [/variable|vf|wght/, '100 900'], [/[1-9]00/, ''], [/thin/, '100'], [/(extra|ultra)light/, '200'], [/light/, '300'], [/medium/, '500'],
    [/(semi|demi)bold/, '600'], [/(extra|ultra)bold/, '800'], [/bold/, '700'], [/black|heavy/, '900'],
  ];
  const hit = names.find(([re]) => re.test(s));
  return {
    family: stem.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || base,
    weight: hit ? hit[1] || /[1-9]00/.exec(s)![0] : '400',
    style: /italic|oblique/.test(s) ? 'italic' : 'normal',
  };
}
