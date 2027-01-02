/** What the idea looks like (drawing, wireframe, design) and what speaks for and against it. */
import { useEffect, useRef, useState } from 'react';
import { Button, Segmented, Textarea } from 'arc-frontend/react';
import type { Answer, DiscussionBlock } from '../../lib/api/discussions';
import type { Idea, IdeaLink, IdeaPoints } from '../../lib/api/ideas';
import { copyTextToClipboard } from '../../lib/taskCopy';
import { MainDrawing } from '../discussion/MainDrawing';
import { SHELL_MOBILE_QUERY, useMediaQuery } from '../../hooks/useMediaQuery';
import { DesignPreview, WireframePreview, type Device } from './IdeaPreview';

type View = 'drawing' | 'wireframe' | 'design';

const VIEWS = [
  { value: 'drawing', label: 'Drawing' },
  { value: 'wireframe', label: 'Wireframe' },
  { value: 'design', label: 'Design' },
];

const LISTS: [keyof IdeaPoints, string][] = [['for', 'For'], ['against', 'Against'], ['open', 'Still open']];

/** The text a person pastes into an AI tool. One line that Claude Code, Codex and another AI all follow. */
export function askFor(kind: 'wireframe' | 'design', idea: Pick<Idea, 'id' | 'title' | 'project_name'>) {
  const made = kind === 'wireframe' ? 'wireframe' : 'design page';
  return `Use the arc-todo-${kind} skill: make a ${made} for the idea "${idea.title}" in Arc Todo project ${idea.project_name}. `
    + `Call get_idea(idea_id="${idea.id}") first, and pass idea_id="${idea.id}" when you create the ${made}.`;
}

interface Props {
  idea: Idea;
  blocks: DiscussionBlock[];
  answers: Record<string, Answer>;
  pressed?: string;
  bare: boolean;
}

export function IdeaStage({ idea, blocks, answers, pressed, bare }: Props) {
  const [view, setView] = useState<View>('drawing');
  const phone = useMediaQuery(SHELL_MOBILE_QUERY);
  const [device, setDevice] = useState<Device>(phone ? 'phone' : 'computer');
  const place = { orgId: idea.organization_id, projectId: idea.project_id };
  return (
    <section className="idea-stage" aria-label="How it looks">
      {!bare && <Segmented label="View" options={VIEWS} value={view} onSelect={(next) => setView(next as View)} />}
      {bare || view === 'drawing' ? (
        <div key="drawing" className="discussion-in idea-drawing">
          <MainDrawing blocks={blocks} answers={answers} place={place} pressed={pressed} />
        </div>
      ) : (
        <MadeFor key={view} idea={idea} kind={view} device={device} onDevice={setDevice} />
      )}
      {!bare && (
        <div className="idea-points">
          {LISTS.map(([key, name]) => (
            <section key={key} className="idea-point" data-kind={key}>
              <h2>{name}</h2>
              {idea.points[key].length ? (
                <ul>{idea.points[key].map((point, at) => <li key={`${at}:${point}`}>{point}</li>)}</ul>
              ) : (
                <p className="idea-quiet">Nothing yet</p>
              )}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

/** A design page lives in the project its address names, which can be another one than the idea's. */
function homeOf(link: IdeaLink, idea: Idea) {
  const [, orgId, projectId] = /^\/organizations\/([^/]+)\/projects\/([^/]+)\//.exec(link.url) ?? [];
  return { orgId: orgId ?? idea.organization_id, projectId: projectId ?? idea.project_id };
}

/** The wireframes or design pages made for the idea, or the text that asks for one. */
function MadeFor({ idea, kind, device, onDevice }: {
  idea: Idea; kind: 'wireframe' | 'design'; device: Device; onDevice: (device: Device) => void;
}) {
  const made = idea.links.filter((link) => link.kind === kind).map((link) => ({ link, place: homeOf(link, idea) }));
  if (made.length) {
    const Preview = kind === 'wireframe' ? WireframePreview : DesignPreview;
    return <Preview key={made.map((one) => one.link.ref_id).join()} made={made} device={device} onDevice={onDevice} />;
  }
  return (
    <div className="idea-made idea-missing discussion-in">
      <p>No {kind} yet</p>
      {idea.state === 'open' && <Ask idea={idea} kind={kind} />}
    </div>
  );
}

function Ask({ idea, kind }: { idea: Idea; kind: 'wireframe' | 'design' }) {
  /** `blocked`: the browser refused to copy, so the text is shown. */
  const [state, setState] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const field = useRef<HTMLTextAreaElement>(null);
  const text = askFor(kind, idea);
  useEffect(() => {
    if (state === 'blocked') field.current?.select();
  }, [state]);

  async function copy() {
    try {
      await copyTextToClipboard(text);
      setState('copied');
    } catch (error) {
      console.error('Could not copy the request', error);
      setState('blocked');
    }
  }

  return (
    <>
      <Button icon={state === 'copied' ? 'check' : 'copy'} onClick={() => void copy()}>
        {state === 'copied' ? 'Copied' : `Copy the ${kind} request`}
      </Button>
      <p className="idea-quiet" role="status">
        {state === 'copied' ? 'Paste it into your AI' : state === 'blocked' ? 'Text selected. Press Ctrl+C to copy.' : ''}
      </p>
      {state === 'blocked' && <Textarea ref={field} readOnly rows={4} value={text} aria-label={`The ${kind} request`} />}
    </>
  );
}
