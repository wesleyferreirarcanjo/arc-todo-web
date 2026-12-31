import { Icon } from 'arc-frontend/react';
import { NowPiece, type NowProps } from '../NowPiece';

export function Done({ goal }: NowProps) {
  const proved = goal.lines.length > 0 && goal.lines.every((line) => line.done && line.proof);
  const finished = proved ? 'Finished with proof' : 'Finished';
  return (
    <NowPiece
      eyebrow="Done"
      title={goal.kind === 'bug' ? `Fixed. Found by ${goal.foundBy === 'ai' ? 'the AI' : 'a person'}` : finished}
    >
      {goal.jobs.length ? (
        <ul className="goal-rows">
          {goal.jobs.map((job) => (
            <li key={job.id}>
              <Icon name="check" />
              <span>{job.title}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </NowPiece>
  );
}
