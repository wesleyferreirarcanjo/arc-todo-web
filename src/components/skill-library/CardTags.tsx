import { useState } from 'react';
import { Button } from 'arc-frontend/react';

export function CardTags({ tags, selected, onSelect }: {
  tags: string[];
  selected?: string[];
  onSelect: (tag: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!tags.length) return null;
  const preview = tags.filter((tag, index) => index < 4 || selected?.includes(tag));
  const hidden = tags.length - preview.length;
  return <div className="library-choices library-card-tags">
    {(expanded ? tags : preview).map(tag => <Button key={tag} size="sm" pressed={selected?.includes(tag)}
      onClick={() => onSelect(tag)}>{tag}</Button>)}
    {hidden > 0 && <Button size="sm" variant="quiet" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Show fewer' : hidden === 1 ? '1 more tag' : hidden + ' more tags'}
    </Button>}
  </div>;
}
