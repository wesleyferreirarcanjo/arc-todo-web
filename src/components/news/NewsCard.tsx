import { Link } from 'react-router-dom';
import { Badge, Button, Menu } from 'arc-frontend/react';
import type { NewsEntry } from '../../lib/api/news';
import { entityAccentStyle } from '../WorkspaceChrome';

export const KIND_LABEL = { change: 'Change', notice: 'Notice' } as const;

interface NewsCardProps {
  entry: NewsEntry;
  onEdit: () => void;
  onTakeDown: () => void;
}

export function NewsCard({ entry, onEdit, onTakeDown }: NewsCardProps) {
  return (
    <article
      className="news-card"
      style={entityAccentStyle(entry.projectColor)}
      data-news={entry.id}
      tabIndex={-1}
      aria-labelledby={`news-${entry.id}`}
    >
      <div className="news-card-head">
        <span className="news-card-project">{entry.projectName}</span>
        <Badge tone={entry.kind === 'change' ? 'info' : 'neutral'}>{KIND_LABEL[entry.kind]}</Badge>
        {entry.important ? <Badge tone="warning">Important</Badge> : null}
        {entry.isNew ? <span className="news-card-new">New</span> : null}
        {entry.canEdit ? (
          <Menu
            className="news-card-menu"
            label={`More for ${entry.title}`}
            align="end"
            items={[
              { label: 'Edit', icon: 'pencil', onSelect: onEdit },
              { label: 'Take down', icon: 'archive', onSelect: onTakeDown },
            ]}
          />
        ) : null}
      </div>
      <h3 id={`news-${entry.id}`}>{entry.title}</h3>
      {entry.body ? <p className="news-card-body">{entry.body}</p> : null}
      {entry.goalUrl ? (
        <Link className="news-card-link" to={entry.goalUrl}>
          See the goal
        </Link>
      ) : entry.authorName ? (
        <p className="news-card-from">From {entry.authorName}</p>
      ) : null}
    </article>
  );
}

/** Stands where the card was, until the person leaves the page. */
export function TakenDownLine({ entry, onUndo }: { entry: NewsEntry; onUndo: () => void }) {
  return (
    <div className="news-down" role="status" data-news={entry.id}>
      <span>{KIND_LABEL[entry.kind]} taken down</span>
      <Button size="sm" aria-label={`Undo: put ${entry.title} back`} onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}
