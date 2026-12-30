import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownContentProps {
  content: string;
  variant: 'preview' | 'full' | 'manual';
  className?: string;
}

export function MarkdownContent({
  content,
  variant,
  className,
}: MarkdownContentProps) {
  const classes = [
    'markdown-content',
    'is-' + variant,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Only the manual's verified figures and walkthroughs should load images.
          ...(variant === 'manual' && { img: ({ alt }: { alt?: string }) => <>{alt}</> }),
          a: ({ href, children }) => {
            if (variant === 'manual' && !/^https?:\/\//i.test(href ?? '')) return <>{children}</>;
            return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
