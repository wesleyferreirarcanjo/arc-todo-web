import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';
import { sessionHubModeLabel, sessionHubNextAction, sessionHubProgress, sessionHubStage, sessionHubSubtitle } from '../../lib/names/hubList';
import { Menu } from 'arc-frontend/react';
import type { ParticipationMode } from '../../types/name-session';

export function formatSessionUpdatedAt(value: string): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function NameSessionRow(props: {
  title: string;
  href: string;
  recommendedName: string | null;
  candidateCount: number;
  updatedAt: string;
  namingGoal?: string | null;
  participationMode?: ParticipationMode | null;
  accent?: string;
  onRename: () => void;
  onDelete: () => void;
}) {
  const updated = formatSessionUpdatedAt(props.updatedAt);
  const subtitle = sessionHubSubtitle({
    candidateCount: props.candidateCount,
    recommendedName: props.recommendedName,
  });
  const stage = sessionHubStage({
    candidateCount: props.candidateCount,
    recommendedName: props.recommendedName,
  });
  const nextAction = sessionHubNextAction({
    candidateCount: props.candidateCount,
    recommendedName: props.recommendedName,
    participationMode: props.participationMode,
  });
  const progress = sessionHubProgress(props.candidateCount);
  const modeLabel = sessionHubModeLabel(props.participationMode);

  return (
    <li
      className={`names-session-row entity-card${props.accent ? ' has-accent' : ''}`}
      style={
        props.accent
          ? ({ '--entity-accent': props.accent } as CSSProperties)
          : undefined
      }
    >
      <Link
        to={props.href}
        className="names-session-row-main"
        title={`Updated ${updated}`}
      >
        <h2 className="names-session-row-title">{props.title}</h2>
        <p className="names-session-row-stage">
          {stage} · {modeLabel} · {progress}
        </p>
        <p className="names-session-row-subtitle">{subtitle}</p>
        <p className="names-session-row-next">{nextAction}</p>
      </Link>
      <div className="names-session-row-actions">
        <Menu
          label="Session actions"
          items={[
            { label: 'Rename', onSelect: props.onRename },
            { label: 'Delete', tone: 'danger', onSelect: props.onDelete },
          ]}
        />
      </div>
    </li>
  );
}
