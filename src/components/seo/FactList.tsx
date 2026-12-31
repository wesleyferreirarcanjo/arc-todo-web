import type { Fact } from '../../lib/seo/nameFacts';

export function FactList(props: { facts: Fact[] }) {
  return (
    <dl className="seo-facts">
      {props.facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd data-tone={fact.tone}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}
