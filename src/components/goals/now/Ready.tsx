import { NowPiece, type NowProps } from '../NowPiece';

/** The start text and "Copy to start" come with the start tray (#arc-1330). */
export function Ready({ goal }: NowProps) {
  return (
    <NowPiece
      eyebrow="Ready"
      title={goal.waitsFor.length ? `Waits for ${goal.waitsFor.join(', ')}` : 'Ready to start'}
    />
  );
}
