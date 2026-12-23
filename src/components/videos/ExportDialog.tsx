import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, Notice, Segmented } from 'arc-frontend/react';
import { ApiError, triggerBrowserDownload } from '../../lib/api/client';
import { uploadProjectVideoFile } from '../../lib/api/videos';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import { exportVideo, pickExportMimeTypes } from '../../lib/videos/exporter';
import type {
  CursorTrack,
  ProjectVideo,
  VideoEditState,
} from '../../types/video';

type ExportPhase = 'choose' | 'exporting' | 'done';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  state: VideoEditState;
  recordingUrl: string;
  sourceW: number;
  sourceH: number;
  cursor: CursorTrack | null;
  background: CanvasImageSource | null;
  title: string;
  orgId: string;
  projectId: string;
  videoId: string;
  onSaved?: (video: ProjectVideo) => void;
}

export function ExportDialog({
  open,
  onClose,
  state,
  recordingUrl,
  sourceW,
  sourceH,
  cursor,
  background,
  title,
  orgId,
  projectId,
  videoId,
  onSaved,
}: ExportDialogProps) {
  const formats = useMemo(
    () => pickExportMimeTypes((mimeType) => MediaRecorder.isTypeSupported(mimeType)),
    [],
  );
  const [mimeType, setMimeType] = useState<string | null>(null);
  const [phase, setPhase] = useState<ExportPhase>('choose');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const formatRef = useRef<HTMLDivElement>(null);
  const previousPhase = useRef<ExportPhase>(phase);
  const selected =
    formats.find((format) => format.mimeType === mimeType) ??
    formats[0] ??
    null;

  useEffect(() => {
    if (!open) return;
    setMimeType(null);
    setPhase('choose');
    setProgress(0);
    setResult(null);
    setError(null);
    setSaveError(null);
    setSaved(false);
  }, [open]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  // The control that had focus is gone when the dialog comes back to this step.
  useEffect(() => {
    if (phase === 'choose' && previousPhase.current !== 'choose') {
      formatRef.current?.querySelector<HTMLElement>('input:checked')?.focus();
    }
    previousPhase.current = phase;
  }, [phase]);

  async function handleExport() {
    if (!selected) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('exporting');
    setProgress(0);
    setError(null);
    setResult(null);
    try {
      const blob = await exportVideo({
        state,
        recordingUrl,
        sourceW,
        sourceH,
        cursor,
        background,
        mimeType: selected.mimeType,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setResult(blob);
      setPhase('done');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setPhase('choose');
      } else {
        setError(userMessage(err, WEB_ERROR.SAVE, { thing: 'the export' }));
        setPhase('choose');
      }
    } finally {
      abortRef.current = null;
    }
  }

  async function handleSave() {
    if (!result || !selected || saved) return;
    setSaving(true);
    setSaveError(null);
    try {
      const video = await uploadProjectVideoFile(
        orgId,
        projectId,
        videoId,
        'export',
        result,
        `export.${selected.ext}`,
      );
      setSaved(true);
      onSaved?.(video);
    } catch (err) {
      setSaveError(
        err instanceof ApiError && err.code
          ? err.code
          : userMessage(err, WEB_ERROR.SAVE, { thing: 'the export' }),
      );
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    if (phase === 'exporting') {
      abortRef.current?.abort();
      return;
    }
    onClose();
  }

  const progressPct = Math.round(progress * 100);

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Export video"
      footer={
        phase === 'choose' ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!selected}
              onClick={() => void handleExport()}
            >
              Export
            </Button>
          </>
        ) : phase === 'exporting' ? (
          <Button onClick={() => abortRef.current?.abort()}>Cancel</Button>
        ) : (
          <>
            <Button onClick={onClose}>Close</Button>
            <Button
              disabled={saving || saved}
              busy={saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saving…' : saved ? 'Saved' : 'Save to project'}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (result && selected) {
                  triggerBrowserDownload(result, `${title}.${selected.ext}`);
                }
              }}
            >
              Download
            </Button>
          </>
        )
      }
    >
      {phase === 'choose' && (
        <>
          {formats.length === 0 ? (
            <p className="status-message">
              This browser cannot record video, so export is unavailable.
            </p>
          ) : (
            <div className="video-panel-field" ref={formatRef}>
              <span className="video-panel-label">Format</span>
              <Segmented
                data-autofocus
                label="Format"
                value={selected?.mimeType ?? ''}
                options={formats.map((format) => ({
                  value: format.mimeType,
                  label: format.label,
                }))}
                onSelect={setMimeType}
              />
            </div>
          )}
          {error && <Notice tone="danger" title={error} />}
        </>
      )}

      {phase === 'exporting' && (
        <>
          <div
            className="names-batch-progress-track"
            role="progressbar"
            aria-label="Export progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
          >
            <span style={{ width: `${progressPct}%` }} />
          </div>
          <p className="status-message">
            Exporting… {progressPct}%. Keep this tab open.
          </p>
        </>
      )}

      {phase === 'done' && result && selected && (
        <>
          <p className="status-message">
            {saved ? 'Saved to this project.' : 'Export ready.'}
          </p>
          {saveError && <Notice tone="danger" title={saveError} />}
        </>
      )}
    </Dialog>
  );
}
