import { Button, Segmented } from 'arc-frontend/react';
import type { GoalPlace, GoalSize } from '../../../lib/api/goals';
import { NowPiece, type NowProps } from '../NowPiece';

const SIZES: { value: GoalSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];
const PLACES: Record<GoalPlace, string> = { new: 'New', next: 'Next', later: 'Later', dropped: 'Dropped' };
const NEXT_STEP: Record<GoalSize, string> = {
  small: 'Small, can start without a talk',
  medium: 'Talk it through first',
  large: 'Large, split it first',
};

export function BacklogItem({ goal, save }: NowProps) {
  const size = goal.size ?? 'medium';
  const small = size === 'small';
  const dropped = goal.place === 'dropped';
  return (
    <NowPiece
      eyebrow={dropped ? 'Dropped' : 'Backlog'}
      title={NEXT_STEP[size]}
      actions={
        <>
          {dropped ? null : (
            <Button variant="quiet" onClick={() => void save({ place: 'dropped' })}>
              Drop
            </Button>
          )}
          <Button onClick={() => void save({ place: goal.place === 'next' || dropped ? 'later' : 'next' })}>
            {goal.place === 'next' || dropped ? 'Later' : 'Next'}
          </Button>
          <Button
            variant="primary"
            icon={small ? 'play' : 'chat'}
            onClick={() => void save({ stage: small ? 'ready' : 'discuss' })}
          >
            {small ? 'Ready to start' : 'Plan with AI'}
          </Button>
        </>
      }
    >
      {goal.suggestion ? (
        <p className="goal-soft">
          The AI would do: {PLACES[goal.suggestion.place]}, {goal.suggestion.size}. {goal.suggestion.why}
        </p>
      ) : null}
      <Segmented
        label="Size"
        options={SIZES}
        value={size}
        onSelect={(value) => void save({ size: value as GoalSize })}
      />
    </NowPiece>
  );
}
