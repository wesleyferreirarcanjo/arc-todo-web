import ReactMarkdown from 'react-markdown';
import type { BlockOf } from './types';

/** Plain text with bold, lists and links. Everything else shows as its words. */
export function Text({ block }: { block: BlockOf<'text'> }) {
  return (
    <div className="discussion-text">
      <ReactMarkdown
        allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'br']}
        unwrapDisallowed
        components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}
      >
        {block.text}
      </ReactMarkdown>
    </div>
  );
}
