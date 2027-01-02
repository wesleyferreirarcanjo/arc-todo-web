/** What the AI found, each with its source or said to be a guess. */
import type { IdeaFinding } from '../../lib/api/ideas';

/** The address as a link, only when it is a web address. */
function webAddress(url: string | null): URL | null {
  try {
    const at = new URL(url ?? '');
    return at.protocol === 'http:' || at.protocol === 'https:' ? at : null;
  } catch {
    return null;
  }
}

export function IdeaFindings({ findings, agent }: { findings: IdeaFinding[]; agent: string | null }) {
  const names = [...new Set(findings.map((finding) => finding.agent).filter(Boolean))];
  const who = names.length > 1 ? 'the AIs' : (names[0] ?? agent ?? 'the AI');
  return (
    <section className="idea-findings">
      <h2>What {who} found</h2>
      {findings.length ? (
        <ul>
          {findings.map((finding) => {
            const at = webAddress(finding.source_url);
            const name = finding.agent ?? agent;
            return (
              <li key={finding.id}>
                <p>{finding.text}</p>
                {finding.guess ? (
                  <p className="idea-guess">{name ? `${name}'s` : "The AI's"} own guess, no source</p>
                ) : at ? (
                  <a className="idea-link" href={at.href} target="_blank" rel="noopener noreferrer">
                    {finding.source_label || at.host + at.pathname.replace(/\/$/, '')}
                  </a>
                ) : (
                  <p className="idea-quiet">{finding.source_label}</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="idea-quiet">Nothing yet</p>
      )}
    </section>
  );
}
