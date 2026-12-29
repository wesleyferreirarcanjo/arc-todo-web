import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Field, Notice } from 'arc-frontend/react';
import { usePageTitle } from '../../hooks/useDocumentChrome';
import { triggerBrowserDownload } from '../../lib/api/client';
import { tutorials, readMedia } from '../../lib/videos/exporter';
import { playLesson, poster, type Lesson } from '../../lib/videos/tutorial-audio';

interface Tutorial extends Lesson {
  title: string;
  jobId: string;
  next: string | null;
  renders: {result: string | null;format: string}[];
}

export function TutorialEditor({project,tutorialId}: {project:string;tutorialId:string}) {
  const [params,setParams] = useSearchParams();
  const revision = Number(params.get('revision'));
  const [lesson,setLesson] = useState<Tutorial>();
  const [index,setIndex] = useState(0);
  const [script,setScript] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<AbortController | null>(null);
  const still = useRef<AbortController | null>(null);
  usePageTitle(lesson?.title ?? 'Tutorial');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const page = (cursor:string) => tutorials<Tutorial>(project,'get',{
        tutorialId,revision,fields:['script','visual','voice'],cursor,
      },controller.signal);
      const data = await page('0');
      while (data.next) {
        const next = await page(data.next);
        data.scenes.push(...next.scenes);
        data.next = next.next;
      }
      setLesson(data);
    }
    setLesson(undefined);
    setError('');
    void load().catch(() => {
      if (!controller.signal.aborted) setError('Could not open this revision. Check the latest tutorial.');
    });
    return () => { controller.abort(); preview.current?.abort(); };
  },[project,tutorialId,revision]);
  const scene = lesson?.scenes[index];
  useEffect(() => { setScript(scene?.script ?? ''); },[scene]);
  useEffect(() => {
    if (!scene || !lesson || !canvas.current) return;
    const controller = new AbortController();
    const {signal} = controller;
    still.current = controller;
    const target = canvas.current;
    void readMedia(project,lesson.jobId,signal)(scene.visualRef)
      .then(blob => poster(target,scene,lesson.brand,blob,signal))
      .catch(() => {
        if (!signal.aborted) setError('Could not load the first frame. Try previewing the scene.');
      });
    return () => controller.abort();
  },[project,lesson,scene]);
  const dirty = script !== scene?.script;
  async function play() {
    if (!lesson || !scene || !canvas.current) return;
    still.current?.abort();
    const controller = new AbortController();
    preview.current = controller;
    setBusy('Previewing');
    setError('');
    try {
      await playLesson({...lesson,scenes:[scene]},canvas.current,
        readMedia(project,lesson.jobId,controller.signal),controller.signal);
    } catch {
      if (!controller.signal.aborted) setError('Could not play this scene. Check the media and try again.');
    } finally {
      setBusy('');
    }
  }
  async function retake() {
    if (!scene) return;
    setBusy('Saving');
    setError('');
    try {
      const next = await tutorials<{revision:number}>(project,'retake',{
        tutorialId,revision,sceneId:scene.id,script:script.trim(),requestId:crypto.randomUUID(),
      });
      setParams({revision:String(next.revision)});
    } catch {
      setError('Could not save. Check the latest revision before retrying.');
    } finally {
      setBusy('');
    }
  }
  async function download(result: string, format: string) {
    if (!lesson) return;
    setError('');
    setBusy('Downloading');
    try {
      const blob = await readMedia(project,lesson.jobId,new AbortController().signal)(result);
      triggerBrowserDownload(blob,lesson.title+'.'+format);
    } catch {
      setError('Could not download this export. Refresh to retry.');
    } finally {
      setBusy('');
    }
  }
  return <div className="diagram-editor-page video-editor-page">
    <header className="diagram-editor-header">
      <div className="diagram-editor-header-main">
        <Link to="../?type=tutorials" relative="path" className="text-link">← Videos</Link>
        <h1 className="diagram-editor-title">{lesson?.title ?? 'Tutorial'}</h1>
      </div>
      <div className="diagram-editor-header-actions">
        <span role="status">{busy || (!lesson && !error ? 'Loading tutorial…' : '')}</span>
        {lesson?.renders.map(({result,format}) => result && <Button key={format} disabled={!!busy}
          onClick={() => void download(result,format)}>Download {format.toUpperCase()}</Button>)}
      </div>
    </header>
    {error && <Notice tone="danger" title={error} />}
    {lesson && scene && <div className="video-editor-body">
      <div className="video-editor-main">
        <div className="video-editor-preview">
          <div className="video-preview">
            <canvas key={scene.id} ref={canvas} width="1280" height="720" className="video-preview-canvas"
              aria-label={scene.script} />
            <div className="video-preview-controls">
              {busy === 'Previewing' ? <Button onClick={() => preview.current?.abort()}>Stop</Button>
                : <Button disabled={!!busy || dirty} onClick={() => void play()}>Preview scene</Button>}
            </div>
          </div>
        </div>
        <aside className="video-editor-side">
          <div className="video-panel tutorial-inspector" key={scene.id}>
            <h2>Scene {index+1}</h2>
            <div role="status">{scene.audioRef ? 'Narration ready' : 'Waiting for narration'} · {lesson.locale}</div>
            {scene.voice && <span>{scene.voice.voice}</span>}
            {scene.redacted && <span>Manually redacted</span>}
            <Field label="Script and captions" value={script} maxLength={120} disabled={!!busy}
              onChange={event => setScript(event.target.value)} />
            <p lang={lesson.locale}>{script}</p>
            <div className="video-panel-actions">
              <Button variant="primary" disabled={!!busy || !script.trim()} onClick={() => void retake()}>
                {dirty ? 'Save for retake' : 'Request retake'}
              </Button>
              {dirty && <Button disabled={!!busy} onClick={() => setScript(scene.script)}>Discard changes</Button>}
            </div>
          </div>
        </aside>
      </div>
      <nav aria-label="Scene timeline" className="video-editor-timeline video-panel">
        <div className="video-panel-actions">
          {lesson.scenes.map((s,i) => <Button key={s.id} aria-current={index === i ? 'step' : undefined}
            disabled={!!busy || dirty} variant={i === index ? 'primary' : 'quiet'} onClick={() => setIndex(i)}>
            {i+1} · {s.audioRef ? 'Ready' : 'Waiting'}
          </Button>)}
        </div>
      </nav>
    </div>}
  </div>;
}
