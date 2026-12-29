import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, Notice, Select } from 'arc-frontend/react';
import { apiDownload, apiRequest } from '../lib/api/client';
import '../components/workflows/viewport.css';
import './design-audit.css';

type Screen = {
  unitId: string; origin: string; persona: string; theme: string; locale: string; width: number; height: number;
  path: string; state: string; status: string; gaps: string[]; sourceRef?: string; referenceRef?: string;
};
export type AuditFinding = {
  id: string; revision: number; unitId: string; kind: 'measured' | 'suggested'; elementKey: string;
  category: string; rule: string; expected: string; observed: string; rationale: string; confidence: number;
  uncertainty: string; bounds: { x: number; y: number; width: number; height: number };
};
type Report = { auditId: string; coverage: Screen[]; findings: AuditFinding[]; next: string | null };

function ImageView({ path, title, children }: { path: string; title: string; children?: ReactNode }) {
  const [image, setImage] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    apiDownload(path, controller.signal).then(({ blob }) => {
      if (controller.signal.aborted) return;
      if (blob.type !== 'image/png') throw new Error('Unexpected evidence format');
      url = URL.createObjectURL(blob);
      setImage({ path, url });
    }).catch(() => { if (!controller.signal.aborted) setImage({ path }); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (image?.path !== path) return <p role="status">Loading image...</p>;
  if (!image.url) return <p role="status">Image unavailable. Check access or capture the page again.</p>;
  return <div className="audit-image"><img src={image.url} alt={title} />{children}</div>;
}

const label = (s: Screen) => s.path + ' · ' + s.state;

export function ProjectDesignAuditPage() {
  const { projectId } = useParams();
  const [params] = useSearchParams();
  const auditId = params.get('auditId') || undefined;
  const base = '/projects/' + encodeURIComponent(projectId!) + '/generation/design-audit';
  return <div className="page-shell hub-page design-audit">
    <header className="page-header">
      <Link to="/designs" className="text-link">Design</Link>
      <h1>Design audit</h1>
    </header>
    <Audit key={base + auditId} base={base} auditId={auditId} initialFinding={params.get('findingId')} />
  </div>;
}

function Audit({ base, auditId, initialFinding }: { base: string; auditId?: string; initialFinding: string | null }) {
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [unit, setUnit] = useState<string>();
  const [selected, setSelected] = useState(initialFinding);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const result = { auditId: auditId ?? '', coverage: [] as Screen[], findings: [] as AuditFinding[], next: null };
      let cursor: string | null = null;
      do {
        const page: Report = await apiRequest(base + '/findings', { method: 'POST', signal,
          body: { auditId: result.auditId || undefined, cursor: cursor ?? undefined } });
        if (signal.aborted) return;
        result.auditId = page.auditId;
        result.coverage.push(...page.coverage);
        result.findings.push(...page.findings);
        cursor = page.next;
      } while (cursor);
      setReport(result);
      setUnit(result.findings.find(f => f.id === initialFinding)?.unitId ?? result.findings[0]?.unitId);
    }
    load().catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [auditId, base, retry, initialFinding]);
  if (failed) return <Notice tone="danger" title="Could not load the audit. Check your project access."
    actions={<Button onClick={() => { setFailed(false); setRetry(retry + 1); }}>Retry</Button>} />;
  if (!report) return <p role="status">Loading coverage...</p>;
  const { coverage, findings } = report;
  const screen = coverage.find(s => s.unitId === unit) ?? coverage[0];
  if (!screen) return <p role="status">No audit yet. Start one through MCP.</p>;
  const rows = [...new Set(coverage.map(label))];
  const widths = [...new Set(coverage.map(s => s.width))].sort((a,b) => a-b);
  const statuses = [...new Set(coverage.map(s => s.status))];
  const issues = findings.filter(f => f.unitId === screen.unitId);
  const current = issues.find(f => f.id === selected) ?? issues[0];
  const evidence = base + '/evidence/' + report.auditId + '/';
  const choose = (s?: Screen) => { setUnit(s?.unitId); setSelected(null); };
  return <section className="wf-matrix">
    <h2>{screen.origin}</h2>
    <p className="page-subtitle">{[screen.persona, screen.theme, screen.locale].join(' · ')}</p>
    <p>{statuses.map(status => coverage.filter(s => s.status === status).length + ' ' + status).join(' · ')}</p>
    <div className="audit-layout">
      <div>
        <Select label="Width" value={String(screen.width)}
          options={widths.map(w => ({ value: String(w), label: w + ' px' }))}
          onSelect={width => choose(coverage.find(s => label(s) === label(screen) && s.width === Number(width)))} />
        <div className="wf-width-table" role="region" aria-label="Coverage by width" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Page and state</th>{widths.map(w =>
              <th key={w} scope="col" data-current={screen.width === w}>{w} px</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row}><th scope="row">{row}</th>
              {widths.map(w => {
                const cell = coverage.find(s => label(s) === row && s.width === w);
                return <td key={w} data-current={screen.width === w}>{cell ?
                  <Button variant="quiet" aria-pressed={cell === screen} aria-label={row + ', ' + w + ' px, ' + cell.status}
                    onClick={() => choose(cell)}>{cell === screen && '✓ '}{cell.status}</Button> : 'Missing'}</td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="wf-layout-review" key={screen.unitId}>
        <h3 aria-live="polite">{label(screen)} · {screen.width} px · {screen.status}</h3>
        {screen.gaps.length > 0 && <p role="status">{screen.gaps.map(g => g.replace(/-/g, ' ')).join(' · ')}</p>}
        {screen.sourceRef && screen.status !== 'blocked' && <ImageView
          path={evidence + screen.unitId + '/overview'} title={'Observed page ' + label(screen)}>
          {issues.map((f, i) => <Fragment key={f.id}><span className="audit-marker" aria-hidden="true" data-selected={f === current}
            style={{ left: f.bounds.x * 100 + '%', top: f.bounds.y * 100 + '%',
              width: f.bounds.width * 100 + '%', height: f.bounds.height * 100 + '%' }} />
            <b aria-hidden="true" className="audit-number" style={{
              left: 'clamp(0px, ' + f.bounds.x * 100 + '% - 1.4rem, 100% - 1.2rem)',
              top: 'clamp(0px, ' + f.bounds.y * 100 + '% ' + (f.bounds.x < .06 ? '- 1.4rem' : '+ 0px') + ', 100% - 1.2rem)',
            }}>{i + 1}</b></Fragment>)}
        </ImageView>}
        {issues.length > 0 && <ol aria-label="Findings">{issues.map((f,i) =>
          <li key={f.id}><Button variant="quiet" aria-pressed={current === f} onClick={() => setSelected(f.id)}>
            {i + 1} · {f.kind === 'measured' ? 'Measured' : 'Visual judgment'} · {f.category} · {f.elementKey}
          </Button></li>)}</ol>}
        {current && <section className="wf-layout-review" key={current.id} aria-live="polite">
          <div className="wf-width-images">
            <div><h4>Observed</h4><ImageView path={evidence + current.id + '/crop'} title={current.observed} />
              <p>{current.observed}</p></div>
            <div><h4>Expected</h4>{screen.referenceRef && <ImageView
              path={evidence + current.id + '/reference'} title="Approved reference" />}
              <p>{current.expected}</p></div>
          </div>
          <p>{current.rationale}</p>
          <p className="page-subtitle">{current.rule} · {Math.round(current.confidence * 100)}% confidence · {current.uncertainty}</p>
        </section>}
      </div>
    </div>
  </section>;
}
