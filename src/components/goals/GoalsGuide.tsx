/** "How this page works": the window of the first visit and the seven steps (#arc-1321). */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Dialog, Icon, IconButton, type IconName } from 'arc-frontend/react';
import { GUIDE_STEPS, visibleTarget, type GuideNow, type GuideWorld } from '../../lib/goals/guide';
import { getGoalsGuideSeen, setGoalsGuideSeen } from '../../lib/storage/appStorage';

const SECTIONS: { icon: IconName; title: string; lines: [string, string][] }[] = [
  {
    icon: 'tool-board',
    title: 'The board',
    lines: [
      ['Projects', 'every project as a card, with its board seen from far away.'],
      ['A project', 'its goals, from Backlog to Done.'],
      ['A system', 'one row for each feature.'],
      ['The map', 'what comes before what, and the pages of the app.'],
    ],
  },
  {
    icon: 'list',
    title: 'The backlog',
    lines: [
      ['New', 'say yes or no to the place the AI chose.'],
      ['Next', 'your order. The AI takes from the top.'],
      ['Later', 'everything else, in groups.'],
    ],
  },
  {
    icon: 'bell',
    title: 'What needs you',
    lines: [
      ['Decide', 'press an option. It becomes a rule of the system.'],
      ['Approve', 'test the screen, then say if it looks right.'],
    ],
  },
  {
    icon: 'play',
    title: 'Start work',
    lines: [
      ['Ready', 'pick cards, or drag one to Running.'],
      ['Copy to start', 'paste the text in the AI opened in that project.'],
    ],
  },
];
const TIPS = ['Press a card to open the whole goal.', 'Press the agents on a card to see what each one does, or stop one.', 'The path at the top takes you back.'];

/** How long a step waits for its button before it is skipped. */
const WAIT_MS = 1500;
const DONE_MS = 900;

interface TourProps extends GuideWorld {
  now: GuideNow;
  onEnd: () => void;
}

function Tour({ now, onEnd, ...world }: TourProps) {
  const [{ at, by }, setStep] = useState({ at: 0, by: 1 });
  /** The step whose button was found: nothing shows before that. */
  const [found, setFound] = useState(-1);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [covered, setCovered] = useState(false);
  const [height, setHeight] = useState(180);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const latest = useRef({ now, world });
  latest.current = { now, world };
  const start = useRef(now);
  const step = GUIDE_STEPS[at];
  const ready = found === at;

  /** Past the last step the guide ends; before the first one it turns forward again. */
  const move = (direction: number, from = at) => {
    const next = from + direction;
    if (next >= GUIDE_STEPS.length) onEnd();
    else setStep(next < 0 ? { at: from + 1, by: 1 } : { at: next, by: direction });
  };

  useEffect(() => {
    let waited = 0;
    let seen = false;
    let preparing = true;
    let timer = 0;
    let stopped = false;
    start.current = latest.current.now;
    setBox(null);
    const follow = () => {
      // The page scrolls and changes by itself, so the ring follows the element.
      const open = !!document.querySelector('dialog[open]');
      setCovered(open);
      if (open) return;
      const element = visibleTarget(step.target);
      const next = element?.getBoundingClientRect() ?? null;
      setBox((old) =>
        old && next && old.top === next.top && old.left === next.left && old.width === next.width && old.height === next.height
          ? old
          : next,
      );
      if (seen) return;
      if (element) {
        seen = true;
        setFound(at);
        const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        element.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
      } else if ((waited += 80) >= WAIT_MS) {
        window.clearInterval(timer);
        move(by);
      }
    };
    void Promise.resolve(step.before?.(latest.current.world)).then(() => {
      if (stopped || !preparing) return;
      preparing = false;
      timer = window.setInterval(follow, 80);
    });
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
    // One run for each step; the rest is read through `latest`.
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = ready && !covered;
  useEffect(() => {
    if (shown) card.current?.focus({ preventScroll: true });
  }, [shown, at]);
  useLayoutEffect(() => {
    if (card.current) setHeight(card.current.offsetHeight);
  });

  const did = ready && (step.done?.(now, start.current) ?? false);
  useEffect(() => {
    if (!did) return;
    const timer = window.setTimeout(() => move(1), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [did]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown) return null;
  const room = document.documentElement.clientWidth || window.innerWidth;
  const width = Math.min(340, room - 32);
  const below = !box || box.bottom + height + 24 < window.innerHeight;
  // Above the phone's bottom bar when there is no room beside the button.
  const top = !box
    ? window.innerHeight - height - 96
    : below
      ? box.bottom + 14
      : box.top - height - 14 > 8
        ? Math.max(16, box.top - height - 14)
        : window.innerHeight - height - 88;
  const left = !box ? (room - width) / 2 : Math.max(16, Math.min(box.left, room - width - 16));
  const last = at === GUIDE_STEPS.length - 1;

  return createPortal(
    <>
      {box ? (
        <div
          className="goals-guide-ring"
          aria-hidden="true"
          style={{ top: box.top - 5, left: box.left - 5, width: box.width + 10, height: box.height + 10 }}
        />
      ) : null}
      <div
        key={at}
        ref={card}
        className="goals-guide-card"
        role="dialog"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ top, left, width }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onEnd();
        }}
      >
        <div className="goals-guide-head">
          <span>
            {at + 1} of {GUIDE_STEPS.length}
          </span>
          <IconButton icon="close" label="End the guide" variant="quiet" size="sm" onClick={onEnd} />
        </div>
        <h2 id={titleId}>{step.title}</h2>
        <p aria-live="polite">{did ? 'Done. That is all it takes.' : step.text}</p>
        <div className="goals-guide-foot">
          {at > 0 ? (
            <Button variant="quiet" size="sm" onClick={() => move(-1)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" size="sm" onClick={() => move(1)}>
            {last ? 'Finish' : step.done && !did ? 'Skip' : 'Next'}
          </Button>
        </div>
      </div>
    </>,
    document.body,
  );
}

interface GoalsGuideProps extends GuideWorld {
  /** Goals that need the person. */
  needs?: number;
  /** Goals picked to start. */
  picked: number;
}

/** The book button of the header, the window of the first visit and the tour. */
export function GoalsGuide({ needs = 0, picked, route, projects, go, setStage }: GoalsGuideProps) {
  // A link to one goal shows the goal; the guide waits for the next visit.
  const [open, setOpen] = useState(() => !getGoalsGuideSeen() && !route.goal);
  const [touring, setTouring] = useState(false);
  const book = useRef<HTMLButtonElement>(null);
  const close = () => {
    setGoalsGuideSeen();
    setOpen(false);
  };

  return (
    <>
      <IconButton ref={book} icon="book" label="How this page works" variant="quiet" onClick={() => setOpen(true)} />
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="How this page works"
        description="One board at every level, and one backlog beside it."
        footer={
          <>
            <Button onClick={close}>Got it, don't show again</Button>
            <Button
              variant="primary"
              icon="pointer"
              data-autofocus=""
              onClick={() => {
                close();
                setTouring(true);
              }}
            >
              Show me, {GUIDE_STEPS.length} steps
            </Button>
          </>
        }
      >
        <div className="goals-guide-body">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3>
                <Icon name={section.icon} />
                {section.title}
              </h3>
              <ul>
                {section.lines.map(([name, text]) => (
                  <li key={name}>
                    <strong>{name}:</strong> {text}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section className="goals-guide-tips">
            <h3>
              <Icon name="question" />
              Quick tips
            </h3>
            <ul>
              {TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        </div>
      </Dialog>
      {touring ? (
        <Tour
          now={{ route, needs, picked }}
          route={route}
          projects={projects}
          go={go}
          setStage={setStage}
          onEnd={() => {
            // The card goes away with its focus, so the focus goes back to where the guide is opened.
            if (document.activeElement?.closest('.goals-guide-card')) book.current?.focus({ preventScroll: true });
            setTouring(false);
          }}
        />
      ) : null}
    </>
  );
}
