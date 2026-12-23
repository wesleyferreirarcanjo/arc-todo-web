import { useEffect, useRef, useState } from 'react';
import { Button, Field, Notice, Segmented } from 'arc-frontend/react';
import { uploadSource } from '../../lib/api/cloud';
import type { CloudUpload } from '../../types/cloud';

export function ArchiveField({ onChange }: { onChange: (value: CloudUpload | null) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<CloudUpload | null>(null);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function upload(next: File) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    onChange(null);
    setFile(next);
    setResult(null);
    setError('');
    if (!next.size || next.size > 8 * 1024 * 1024) {
      setError('Choose a non-empty ZIP or tar.gz up to 8 MiB.');
      return;
    }
    setProgress(0);
    try {
      const uploaded = await uploadSource(next, current.signal, setProgress);
      if (controller.current !== current) return;
      onChange(uploaded);
      setResult(uploaded);
    } catch (err) {
      if (controller.current === current) setError((err as Error).message);
    } finally {
      if (controller.current === current) setProgress(null);
    }
  }

  return (
    <div className="cloud-fieldset cloud-source-fields">
      <Field label="ZIP or tar.gz (8 MiB max)" type="file" accept=".zip,.tar.gz,.tgz"
        disabled={progress !== null}
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (next) void upload(next);
        }} />
      <div role="status" className="status-message">
        {file && [file.name, file.size.toLocaleString() + ' bytes'].join(' · ')}
        {result && ' · SHA-256 ' + result.digest.slice(0, 12) + ' · ' + result.uploadMs + ' ms'}
      </div>
      {progress !== null && (
        <div className="hub-actions">
          <progress aria-label="Upload progress" max={100} value={progress} />
          <Button type="button" onClick={() => controller.current?.abort()}>Cancel upload</Button>
        </div>
      )}
      {error && <Notice tone="danger" title={error} />}
      {error && file && <Button type="button" onClick={() => void upload(file)}>Retry upload</Button>}
    </div>
  );
}

export type BuildMode = 'auto' | 'dockerfile';

export function BuildFields(props: {
  mode: BuildMode;
  context: string;
  dockerfile: string;
  start: string;
  onMode: (v: BuildMode) => void;
  onContext: (v: string) => void;
  onDockerfile: (v: string) => void;
  onStart: (v: string) => void;
}) {
  return (
    <div className="cloud-fieldset cloud-source-fields">
      <Segmented className="cloud-choice" label="Build method" value={props.mode}
        onSelect={(v) => props.onMode(v as BuildMode)}
        options={[{ value: 'auto', label: 'Auto' }, { value: 'dockerfile', label: 'Dockerfile' }]} />
      <Field label="Build context" value={props.context} placeholder="."
        onChange={(e) => props.onContext(e.target.value)} />
      {props.mode === 'dockerfile' && (
        <Field label="Dockerfile" value={props.dockerfile}
          onChange={(e) => props.onDockerfile(e.target.value)} />
      )}
      <Field label="Start command (optional)" value={props.start}
        onChange={(e) => props.onStart(e.target.value)} />
    </div>
  );
}
