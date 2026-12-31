import { shows, type BlockOf, type Follow } from './types';

export function Lanes({ block, follow }: { block: BlockOf<'lanes'>; follow: Follow }) {
  return (
    <ul className="dlanes" aria-label={block.title ?? 'What runs at the same time'}>
      {block.lanes.filter((l) => shows(l, follow)).map((lane) => (
        <li key={lane.id} className="dlane discussion-in">
          <b>{lane.label}</b>
          <ol>{lane.items.map((item, i) => <li key={`${i}-${item}`} className="discussion-in">{item}</li>)}</ol>
        </li>
      ))}
    </ul>
  );
}
