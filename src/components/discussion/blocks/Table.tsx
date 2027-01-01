import type { BlockOf } from './types';

export function Table({ block }: { block: BlockOf<'table'> }) {
  return (
    <div className="discussion-scroll discussion-surface" tabIndex={0} role="group" aria-label={block.title ?? 'Table'}>
      <table className="discussion-table">
        <thead><tr>{block.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
