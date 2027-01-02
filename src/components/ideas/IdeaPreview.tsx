/** The wireframes and the design screens made for an idea, large enough to judge without leaving its page. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Pressable, Segmented, Skeleton } from 'arc-frontend/react';
import { fetchDesignBoardImage, fetchDesignBoards, type DesignBoardRef } from '../../lib/api/design';
import type { DiscussionPlace } from '../../lib/api/discussions';
import type { IdeaLink } from '../../lib/api/ideas';
import { fetchProjectWireframe } from '../../lib/api/wireframes';

export type Device = 'computer' | 'phone';

export interface Made { link: IdeaLink; place: DiscussionPlace }

interface Props {
  made: Made[];
  device: Device;
  onDevice: (device: Device) => void;
}

const DEVICES = [{ value: 'computer', label: 'Computer' }, { value: 'phone', label: 'Phone' }];

/** The narrowest page a wireframe is laid out in as a computer. In less room it is made smaller, not narrower. */
const COMPUTER = 1280;

function Bar({ title, to, open, device, onDevice }: {
  title: string; to: string; /** The full name of the link, for a screen reader. */ open: string; device?: Device; onDevice: Props['onDevice'];
}) {
  return (
    <div className="idea-preview-bar">
      <strong>{title}</strong>
      {device && <Segmented label="Screen size" options={DEVICES} value={device} onSelect={(next) => onDevice(next as Device)} />}
      <Link className="arc-btn" to={to} aria-label={open}><span className="arc-btn-content">Open</span></Link>
    </div>
  );
}

const Failed = ({ retry }: { retry: () => void }) => (
  <div className="idea-preview-failed" role="alert">
    <p>This did not load.</p>
    <Button onClick={retry}>Try again</Button>
  </div>
);

/** What else there is to see. One thing needs no list. */
function Others({ items, current, device, onPick }: {
  items: { key: string; name: string; picture?: ReactNode }[]; current: string; device?: Device; onPick: (key: string) => void;
}) {
  if (items.length < 2) return null;
  return (
    <div className="idea-preview-others" data-device={device} role="group" aria-label="Screens">
      {items.map(({ key, name, picture }) => (
        <Pressable key={key} aria-current={key === current ? 'true' : undefined} onClick={() => onPick(key)}>
          {picture && <span className="idea-preview-small">{picture}</span>}
          <span>{name}</span>
        </Pressable>
      ))}
    </div>
  );
}

/** The wireframe itself: every button in it works here. */
export function WireframePreview({ made, device, onDevice }: Props) {
  const [chosen, setChosen] = useState(made[0].link.ref_id);
  const { link, place } = made.find((one) => one.link.ref_id === chosen) ?? made[0];
  return (
    <div className="idea-preview discussion-in">
      <Bar title={link.title} to={link.url} open="Open the wireframe" device={device} onDevice={onDevice} />
      <LiveWireframe key={link.ref_id} id={link.ref_id} title={link.title} place={place} device={device} />
      <Others items={made.map((one) => ({ key: one.link.ref_id, name: one.link.title }))} current={link.ref_id} onPick={setChosen} />
    </div>
  );
}

function LiveWireframe({ id, title, place: { orgId, projectId }, device }: {
  id: string; title: string; place: DiscussionPlace; device: Device;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [room, setRoom] = useState({ width: 0, height: 0 });

  useEffect(() => {
    let stopped = false;
    setFailed(false);
    fetchProjectWireframe(orgId, projectId, id).then(
      (wireframe) => { if (!stopped) setHtml(wireframe.html); },
      (error: unknown) => {
        console.error('Could not load the wireframe', error);
        if (!stopped) setFailed(true);
      },
    );
    return () => { stopped = true; };
  }, [orgId, projectId, id, tries]);

  useLayoutEffect(() => {
    const box = frame.current!;
    const measure = () => setRoom((old) => (
      old.width === box.clientWidth && old.height === box.clientHeight ? old : { width: box.clientWidth, height: box.clientHeight }
    ));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  const scale = device === 'computer' && room.width ? Math.min(1, room.width / COMPUTER) : 1;
  return (
    <div ref={frame} className="idea-preview-frame" data-device={device}>
      {failed ? <Failed retry={() => setTries((n) => n + 1)} /> : html ? (
        // Scripts run in an opaque origin, as on the page of the wireframe. Another size keeps what was pressed in it.
        <iframe title={title} sandbox="allow-scripts" srcDoc={html}
          style={scale < 1 ? { width: COMPUTER, height: room.height / scale, transform: `scale(${scale})` } : undefined} />
      ) : <Skeleton height="100%" />}
    </div>
  );
}

interface Screen extends Made { key: string; board: DesignBoardRef }

const deviceOf = ({ board }: Screen): Device => (board.width < 600 ? 'phone' : 'computer');

/** "Search · 1440 · Before typing" is "Search · Before typing": the switch already says the size. */
const shortName = ({ board }: Screen) => board.name.split(' · ').filter((part) => !/^\d{3,4}$/.test(part)).join(' · ') || board.name;

const FAILED = 'failed';

/** Every screen of the design pages: one large, the others as small pictures under it. */
export function DesignPreview({ made, device, onDevice }: Props) {
  const [screens, setScreens] = useState<Screen[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [chosen, setChosen] = useState('');
  const [images, setImages] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());
  // Every read of the idea gives new objects. The caller sets a new `key` when other pages are linked.
  const pages = useRef(made);

  useEffect(() => {
    let stopped = false;
    setFailed(false);
    void Promise.all(pages.current.map(async ({ link, place }) => {
      try {
        const boards = await fetchDesignBoards(place.orgId, place.projectId, link.ref_id);
        return boards.map((board): Screen => ({ key: `${link.ref_id}/${board.id}`, link, place, board }));
      } catch (error) {
        // One page that is gone does not hide the others.
        console.error('Could not read a design page', error);
        return null;
      }
    })).then((read) => {
      if (stopped) return;
      if (read.every((one) => !one)) setFailed(true);
      else setScreens(read.flatMap((one) => one ?? []));
    });
    return () => { stopped = true; };
  }, [tries]);

  const all = screens ?? [];
  const sizes = new Set(all.map(deviceOf));
  const size = sizes.has(device) ? device : [...sizes][0];
  const shown = all.filter((screen) => deviceOf(screen) === size);
  const before = all.find((screen) => screen.key === chosen);
  // The other size of the same screen, when the size was switched.
  const current = shown.find((screen) => screen.key === chosen)
    ?? shown.find((screen) => before && screen.link.ref_id === before.link.ref_id && shortName(screen) === shortName(before))
    ?? shown[0];

  // The API draws only a few screens at a time, so the small pictures come one after another. The large one does not wait.
  const wanted = [current, ...shown].find((screen) => screen && !images[screen.key]);
  useEffect(() => {
    if (!wanted || asked.current.has(wanted.key)) return;
    const { key, link, place, board } = wanted;
    asked.current.add(key);
    fetchDesignBoardImage(place.orgId, place.projectId, link.ref_id, board.id).then(
      (src) => setImages((old) => ({ ...old, [key]: src })),
      (error: unknown) => {
        console.error('Could not draw a screen', error);
        setImages((old) => ({ ...old, [key]: FAILED }));
      },
    );
  }, [wanted]);

  const retry = (key: string) => {
    asked.current.delete(key);
    setImages(({ [key]: _, ...rest }) => rest);
  };
  const names = shown.map(shortName);
  const nameOf = (screen: Screen) => {
    const name = shortName(screen);
    return names.filter((one) => one === name).length > 1 ? screen.board.name : name;
  };

  if (!current) {
    return (
      <div className="idea-preview discussion-in">
        <div className="idea-preview-frame" data-device="computer">
          {failed ? <Failed retry={() => setTries((n) => n + 1)} />
            : screens ? <p className="idea-preview-failed">The design is still empty</p> : <Skeleton height="100%" />}
        </div>
      </div>
    );
  }
  const { board, key, link } = current;
  const image = images[key];
  const name = nameOf(current);
  /** A whole page is taller than the frame, so it scrolls. A wide screen is seen whole. */
  const whole = board.width > board.height;
  return (
    <div className="idea-preview discussion-in">
      <Bar title={name} to={`${link.url}${link.url.includes('?') ? '&' : '?'}board=${encodeURIComponent(board.id)}`}
        open="Open the design" device={sizes.size > 1 ? size : undefined} onDevice={onDevice} />
      <div key={key} className="idea-preview-frame" data-device={size} data-whole={whole || undefined}
        style={whole ? { aspectRatio: `${board.width} / ${board.height}` } : undefined}
        {...(whole ? {} : { tabIndex: 0, role: 'group', 'aria-label': name })}>
        {image === FAILED ? <Failed retry={() => retry(key)} />
          : image ? <img className="discussion-in" src={image} alt={name} style={{ maxWidth: board.width }} />
            : <Skeleton height="100%" />}
      </div>
      <Others current={key} device={size} onPick={setChosen} items={shown.map((screen) => {
        const src = images[screen.key];
        return {
          key: screen.key,
          name: nameOf(screen),
          picture: src && src !== FAILED ? <img className="discussion-in" src={src} alt="" /> : src ? ' ' : <Skeleton height="100%" />,
        };
      })} />
    </div>
  );
}
