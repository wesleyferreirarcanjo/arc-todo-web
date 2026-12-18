import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import { ChoiceGroup } from '../ChoiceGroup';
import type { ChangeAuthor, ChangeSide } from './useDesignChanges';

const SIDES = [{ value: 'before', label: 'Before' }, { value: 'after', label: 'After' }];

/** Fades the canvas in after Before / After swaps its doc; a fade only, so reduced motion keeps it. */
function fadeCanvas() {
  // ponytail: 150ms mirrors --duration-micro; read the token if the scale changes.
  document.querySelector('.design-viewer-canvas .design-canvas')
    ?.animate?.([{ opacity: 0.3 }, { opacity: 1 }], { duration: 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

/** One row under the View header: who changed the page since the person's last visit, and Before / After. */
export function ChangeBanner({ by, canCompare, side, onSide }: {
  by: ChangeAuthor;
  canCompare: boolean;
  side: ChangeSide;
  onSide: (side: ChangeSide) => void;
}) {
  return (
    <div className="design-change-banner" role="status">
      <p>
        {by.name ? `Changed by ${by.name}` : 'Changed'}
        {by.task && ` · ${by.task}`}
        {' · '}
        <time dateTime={by.at}>{formatAnalyticsRelativeTime(by.at)}</time>
      </p>
      {canCompare && (
        <ChoiceGroup name="design-change-side" label="Compare" value={side} options={SIDES}
          onChange={(next) => {
            onSide(next === 'before' ? 'before' : 'after');
            requestAnimationFrame(fadeCanvas);
          }} />
      )}
    </div>
  );
}
