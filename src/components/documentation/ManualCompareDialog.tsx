import { Badge, Button, Dialog } from 'arc-frontend/react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { Prose } from '../../lib/api/documentation';
import { diffChapter } from '../../lib/documentation/manualView';

interface Props {
  open: boolean;
  onClose: () => void;
  accentColor?: string;
  audience: string;
  locale: string;
  revision: number;
  original: Prose;
  current: Prose;
}

export function ManualCompareDialog({ open, onClose, accentColor, audience, locale, revision, original, current }: Props) {
  const phone = useMediaQuery('(max-width: 640px)');
  const diff = open && diffChapter(original, current);

  return <Dialog open={open} onClose={onClose} title="Compare changes" accentColor={accentColor}
    eyebrow={phone ? undefined : 'Chapter diff · ' + audience}
    description={current.title + ' · Revision ' + revision}
    footer={phone ? <Button variant="primary" onClick={onClose}>Done · Back to reader</Button> : <>
      <Button onClick={onClose}>Back to reader</Button>
      <Button variant="primary" onClick={onClose}>Keep current</Button>
    </>}>
    {diff && <div className="manual-stack">
      <div className="manual-actions">
        <Badge tone="info">{diff.changedCount} {diff.changedCount === 1 ? 'paragraph' : 'paragraphs'} updated</Badge>
        <Badge>{diff.unchangedCount} unchanged</Badge>
        <Badge>Example {diff.exampleChanged ? 'updated' : 'unchanged'}</Badge>
      </div>
      {diff.blocks.map((block, index) => <div key={index} className="manual-diff-block" data-kind={block.kind}>
        <strong>{block.kind === 'added' ? '+ ' : block.kind === 'removed' ? '− ' : ''}{block.label}</strong>
        <p lang={block.kind === 'unchanged' ? undefined : locale}>{block.text}</p>
      </div>)}
    </div>}
  </Dialog>;
}
