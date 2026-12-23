import { useMemo, type ReactNode } from 'react';
import { Branch, type Curve } from './Branch';
import { Frame } from './VisitInspector';
import type { WorkflowDraft, WorkflowStep } from '../../lib/workflows/library';
import type { Recorded } from '../../lib/workflows/runStream';
import { Button, Pressable } from 'arc-frontend/react';

export function MiniPlayer({
  header,
  canvas,
  player,
  hidden,
}: {
  header: ReactNode;
  canvas: ReactNode;
  player: ReactNode;
  hidden: boolean;
}) {
  return (
    <div className="run-mini">
      <section className="wf-map">
        {header}
        {canvas}
      </section>
      {!hidden && <aside>{player}</aside>}
    </div>
  );
}

export function Path({
  project,
  step,
  draft,
  events,
  mobile,
  mini,
  select,
  inspect,
  pause,
  active,
  review,
  changedId,
}: {
  project: string;
  step: WorkflowStep;
  draft: WorkflowDraft;
  events: Recorded[];
  mobile: boolean;
  mini: boolean;
  select: (seq: number) => void;
  inspect: (step: string) => void;
  pause: () => void;
  active: string;
  review: ReactNode;
  changedId?: string;
}) {
  const width = mini ? (mobile ? 130 : 224) : mobile ? 124 : 166;
  const { nodes, curves } = useMemo(() => {
    const nodes = [
      {
        step,
        x: mini ? (mobile ? 14 : 40) : 6,
        y: mini ? (mobile ? 249 : 341) : 250,
        depth: 0,
        label:
          mini && !mobile
            ? draft.steps.indexOf(step) + 1 + ' / ' + step.target
            : 'Step ' + (draft.steps.indexOf(step) + 1),
      },
    ];
    const curves: Curve[] = [];
    const seen = new Set([step.id]);
    for (const node of nodes) {
      if (node.depth >= (mini && !mobile ? 2 : 1)) continue;
      const next = draft.edges.filter((e) => e.from === node.step.id && !seen.has(e.to));
      next.forEach((edge, i) => {
        const child = draft.steps.find((s) => s.id === edge.to);
        if (!child) return;
        const wide = mini && !mobile;
        const x = node.x + (wide ? 354 : mini ? 217 : mobile ? 214 : 270);
        const gap = wide ? (node.depth ? 240 : 320) : 200;
        let y = node.y + (next.length === 1 ? 0 : i * gap - (wide && !node.depth ? 140 : 100));
        while (nodes.some((n) => n.x === x && Math.abs(n.y - y) < gap - 30)) y += gap;
        curves.push({
          x: node.x + width + (mobile ? 8 : 10),
          y: node.y,
          width: wide ? 112 : 72,
          dy: y - node.y,
          muted: false,
        });
        nodes.push({ step: child, x, y, depth: node.depth + 1, label: edge.condition });
        seen.add(child.id);
      });
    }
    return { nodes, curves };
  }, [draft, step, width, mini, mobile]);
  return (
    <div className="wf-forks" onScroll={pause}>
      <div
        className="wf-scene"
        style={{
          width: Math.max(...nodes.map((n) => n.x)) + width + 6,
          height: Math.max(
            mini ? (mobile ? 0 : 680) : 500,
            ...nodes.map((n) => n.y + (mobile ? 124 : 165)),
          ),
          // Room above the first step is only for branches that go up.
          marginTop: mini ? 40 + (width * 5) / 16 - Math.min(...nodes.map((n) => n.y)) : undefined,
        }}
      >
        {!!curves.length && <Branch curves={curves} />}
        {nodes.map(({ step: s, x, y, label, depth }) => {
          const visit = [...events].reverse().find((e) => e.stepId === s.id);
          const preview = draft.screens.find((screen) => screen.id === s.screenId)?.maskedImageRef;
          return (
            <Pressable
              className="wf-node"
              key={s.id}
              data-entry={!depth}
              data-status={mini && depth && changedId === s.id ? 'changed' : undefined}
              style={{ width, left: x, top: y - (width * 5) / 16 }}
              onClick={() => (visit ? select(visit.seq) : inspect(s.id))}
            >
              <small>{label}</small>
              {visit ? (
                <Frame key={visit.seq} project={project} visit={{ ...visit, order: visit.seq }} title={s.screenId} />
              ) : preview ? (
                <img src={'/' + preview} alt="" />
              ) : (
                <span>No preview</span>
              )}
              <strong>{s.screenId}</strong>
              <small>
                {!depth
                  ? active
                  : visit?.outcome ||
                    (mini && changedId === s.id
                      ? 'Check change'
                      : depth === 1 && y > 250
                        ? 'Other branch'
                        : 'Pending')}
              </small>
            </Pressable>
          );
        })}
        {mini && !mobile && (
          <>
            <div className="wf-actions">
              <small>Actions on {step.screenId}</small>
              {events
                .filter(
                  (e) =>
                    draft.steps.some((s) => s.id === e.stepId && s.screenId === step.screenId),
                )
                .slice(-3)
                .map((e) => (
                  <Button
                    key={e.seq}
                    aria-current={e === events[events.length - 1]}
                    variant="quiet"
                    size="sm"
                    onClick={() => select(e.seq)}
                  >
                    {e.seq} {draft.steps.find((s) => s.id === e.stepId)?.target || e.stepId}
                  </Button>
                ))}
            </div>
            {review && (
              <div
                className="wf-review"
                style={{ top: Math.max(609, ...nodes.filter((n) => n.depth === 2).map((n) => n.y + 140)) }}
              >
                {review}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
