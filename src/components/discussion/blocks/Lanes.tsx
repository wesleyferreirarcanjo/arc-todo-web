import type { CSSProperties } from 'react';
import { Icon } from 'arc-frontend/react';
import type { LaneItem } from '../../../lib/api/discussions';
import { shows, type Active, type BlockOf } from './types';

const STATES = {
  working: ['Working', 'spinner'], waits: ['Waits', 'pause'], needs_you: ['Needs you', 'user'], done: ['Done', 'check'],
} as const satisfies Record<NonNullable<LaneItem['state']>, readonly [string, string]>;

export function Lanes({ block, active }: { block: BlockOf<'lanes'>; active: Active }) {
  const lanes = block.lanes.filter((l) => shows(l, active))
    .map((l) => ({ ...l, items: l.items.filter((item) => shows(item, active)) }));
  const busy = lanes.filter((l) => l.items.length);
  const idle = lanes.filter((l) => !l.items.length);
  const per = Math.max(1, ...busy.map((l) => l.items.length));
  const summary = (block.summary ?? []).filter((line) => shows(line, active));

  return (
    <div className="dlanes-pane discussion-surface">
      {block.summary && (
        <div className="dlanes-summary" role="status">
          {summary.map((line) => <p key={line.text}>{line.text}</p>)}
        </div>
      )}
      {/* One goal for each lane reads as a board of lanes side by side. */}
      <ul className="dlanes" data-many={per === 1 && busy.length > 3} style={{ '--per': per } as CSSProperties}
        aria-label={block.title ?? 'What runs at the same time'}>
        {busy.map((lane) => (
          <li key={lane.id} className="dlane discussion-in">
            <b>{lane.label}</b>
            <ol>
              {lane.items.map((item) => (
                <li key={item.id} className="dchip discussion-in" data-state={item.state}>
                  <span>{item.label}</span>
                  {item.state && <em><Icon name={STATES[item.state][1]} />{STATES[item.state][0]}</em>}
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ul>
      {idle.length > 0 && (
        <ul className="dlanes-idle" aria-label="Nothing to do">
          {idle.map((lane) => <li key={lane.id} className="discussion-in"><b>{lane.label}</b>Nothing to do</li>)}
        </ul>
      )}
    </div>
  );
}
