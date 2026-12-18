import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { ProjectVideoSummary } from '../../types/video';

export function formatVideoDuration(durationMs: number | null): string {
  if (durationMs == null) return 'No recording yet';
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatUpdatedAt(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

interface VideoCardProps {
  video: ProjectVideoSummary;
  editorPath: string;
  orgName?: string;
  projectName?: string;
  accentColor?: string;
  downloadingExport?: boolean;
  onRename: () => void;
  onDelete: () => void;
  onDownloadExport?: () => void;
}

export function VideoCard({
  video,
  editorPath,
  orgName,
  projectName,
  accentColor,
  downloadingExport = false,
  onRename,
  onDelete,
  onDownloadExport,
}: VideoCardProps) {
  const where = [orgName, projectName].filter(Boolean).join(' · ');
  return (
    <li
      className="diagram-card entity-card"
      style={
        accentColor
          ? ({ '--entity-accent': accentColor } as CSSProperties)
          : undefined
      }
    >
      <div className="diagram-card-body">
        <h2 className="diagram-card-title">
          <Link to={editorPath}>{video.title}</Link>
        </h2>
        <p className="diagram-card-meta">
          {where && `${where} · `}
          {formatVideoDuration(video.durationMs)} · Updated{' '}
          {formatUpdatedAt(video.updatedAt)}
          {video.hasExport && (
            <>
              {' '}
              <span className="badge badge-success">Exported</span>
            </>
          )}
        </p>
        <div className="diagram-card-actions">
          <span className="hub-card-open" aria-hidden="true">
            Open video
          </span>
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={onRename}
          >
            Rename
          </button>
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={onDelete}
          >
            Delete
          </button>
          {video.hasExport && onDownloadExport && (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={downloadingExport}
              onClick={onDownloadExport}
            >
              {downloadingExport ? 'Downloading…' : 'Download export'}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
