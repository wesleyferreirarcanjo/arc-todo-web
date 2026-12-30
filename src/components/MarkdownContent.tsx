import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownContentProps {
  content: string;
  variant: 'preview' | 'full' | 'manual';
  className?: string;
  textOnly?: boolean;
}

export function MarkdownContent({
  content,
  variant,
  className,
  textOnly,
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
          ...((textOnly || variant === 'manual') && { img: ({ alt }: { alt?: string }) => <>{alt}</> }),
          a: ({ href, children }) => {
            if (textOnly) return <>{children}</>;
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
