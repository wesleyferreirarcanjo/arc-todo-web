/** Everything made for a goal, in the goal window (#arc-1338). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Icon, IconButton, Palette, Toast } from 'arc-frontend/react';
import type { IconName } from 'arc-frontend/icons';
import { fetchDesign, fetchDesignPages } from '../../lib/api/design';
import { fetchProjectDiagrams } from '../../lib/api/diagrams';
import { contents } from '../../lib/api/documentation';
import { apiRequest } from '../../lib/api/client';
import { addGoalLink, removeGoalLink, type Goal, type GoalLink, type LinkKind } from '../../lib/api/goals';
import { fetchProductMaps } from '../../lib/api/product';
import { fetchProjectVideos } from '../../lib/api/videos';
import { fetchProjectWireframes } from '../../lib/api/wireframes';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { primaryNav } from '../../lib/nav/primaryNav';
import { listWorkflows } from '../../lib/workflows/library';

const menu = primaryNav.flatMap((entry) => (entry.kind === 'group' ? entry.children : [entry]));
const fromMenu = (to: string) => menu.find((entry) => entry.to === to)!.icon;

/** The icon of the tool in the menu; a discussion has no menu entry. */
const KINDS: Record<GoalLink['kind'], { name: string; icon: IconName }> = {
  workflow: { name: 'Workflow', icon: fromMenu('/workflows') },
  wireframe: { name: 'Wireframe', icon: fromMenu('/wireframes') },
  diagram: { name: 'Diagram', icon: fromMenu('/diagrams') },
  design: { name: 'Design page', icon: fromMenu('/designs') },
  video: { name: 'Video', icon: fromMenu('/videos') },
  document: { name: 'Guide', icon: fromMenu('/documentation') },
  discussion: { name: 'Discussion', icon: 'chat' },
};

const REVIEWS = { waiting: 'To review', approved: 'Approved', changes: 'Needs changes' };
const RESULTS = { passed: 'Passed', failed: 'Failed', blocked: 'Blocked', running: 'Running' };

interface Linkable {
  kind: LinkKind;
  refId: string;
  label: string;
}

async function allWorkflows(projectId: string): Promise<Linkable[]> {
  const found: Linkable[] = [];
  let cursor: string | undefined;
  do {
    const page = await listWorkflows(projectId, { limit: 50, order: 'recent', cursor });
    found.push(...page.summaries.map((w) => ({ kind: 'workflow' as const, refId: w.workflowId, label: w.name })));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return found;
}

/** A Product map is a guide only when it has chapters. */
async function allGuides(orgId: string, projectId: string): Promise<Linkable[]> {
  const maps = await fetchProductMaps(orgId, projectId);
  const found = await Promise.all(
    maps.map(async (map) =>
      (await contents(projectId, map.id)).chapters.length
        ? [{ kind: 'document' as const, refId: map.id, label: map.name }]
        : [],
    ),
  );
  return found.flat();
}

/** A project without a design has no pages to ask for. */
async function allDesignPages(orgId: string, projectId: string): Promise<Linkable[]> {
  if (!(await fetchDesign(orgId, projectId))) return [];
  const pages = await fetchDesignPages(orgId, projectId);
  return pages
    .filter((page) => page.kind === 'screen')
    .map((page) => ({ kind: 'design', refId: page.id, label: page.name }));
}

const titled = (kind: LinkKind, rows: Promise<{ id: string; title: string }[]>): Promise<Linkable[]> =>
  rows.then((list) => list.map((row) => ({ kind, refId: row.id, label: row.title })));

/** What exists in the project. One tool that fails does not hide the others. */
async function fetchLinkable(orgId: string, projectId: string) {
  const answers = await Promise.allSettled([
    allDesignPages(orgId, projectId),
    allWorkflows(projectId),
    titled('wireframe', fetchProjectWireframes(orgId, projectId)),
    titled('diagram', fetchProjectDiagrams(orgId, projectId)),
    titled('video', fetchProjectVideos(orgId, projectId)),
    allGuides(orgId, projectId),
    titled('discussion', apiRequest(`/organizations/${orgId}/projects/${projectId}/discussions`)),
  ]);
  return {
    items: answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : [])),
    failed: answers.some((answer) => {
      if (answer.status === 'rejected') console.error('Could not list what can be linked', answer.reason);
      return answer.status === 'rejected';
    }),
  };
}

interface LinksPieceProps {
  goal: Goal;
  orgId: string;
  change: (call: () => Promise<unknown>) => Promise<boolean>;
}

export function LinksPiece({ goal, orgId, change }: LinksPieceProps) {
  const { base } = useMotionTransition();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof fetchLinkable>> | null>(null);
  const [removed, setRemoved] = useState<Linkable | null>(null);
  const links = goal.links ?? [];
  const { id, projectId } = goal;

  useEffect(() => {
    if (!adding) return undefined;
    let cancelled = false;
    setFound(null);
    void fetchLinkable(orgId, projectId).then((answer) => {
      if (!cancelled) setFound(answer);
    });
    return () => {
      cancelled = true;
    };
  }, [adding, orgId, projectId]);

  const free = (found?.items ?? []).filter(
    (item) =>
      !links.some((link) => link.kind === item.kind && link.refId === item.refId) &&
      `${item.label} ${KINDS[item.kind].name}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const key = (item: { kind: string; refId: string }) => `${item.kind}:${item.refId}`;

  async function remove(link: Linkable) {
    if (await change(() => removeGoalLink(orgId, projectId, id, link.kind, link.refId))) setRemoved(link);
  }

  function undo() {
    const link = removed!;
    setRemoved(null);
    void change(() => addGoalLink(orgId, projectId, id, link.kind, link.refId));
  }

  return (
    <section className="goal-part goal-links">
      {links.length ? (
        <>
          <h3>Links</h3>
          <ul className="goal-link-rows">
            <AnimatePresence initial={false}>
              {links.map((link) => {
                const { kind, refId, label } = link;
                return (
                  <motion.li
                    key={key(link)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={base}
                  >
                    <Link to={link.url}>
                      <Icon name={KINDS[kind].icon} />
                      <span>
                        {label}
                        {kind === 'workflow' ? (
                          <small data-result={link.result}>{link.result ? RESULTS[link.result] : 'Not run'}</small>
                        ) : null}
                        {link.review ? (
                          <small data-result={link.review === 'approved' ? 'passed' : undefined}>{REVIEWS[link.review]}</small>
                        ) : null}
                      </span>
                    </Link>
                    <IconButton
                      icon="close"
                      size="sm"
                      variant="quiet"
                      label={`Remove link to ${label}`}
                      onClick={() => void remove({ kind, refId, label })}
                    />
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </>
      ) : null}
      <Button
        className="goal-link-add"
        variant="quiet"
        size="sm"
        icon="plus"
        onClick={() => {
          setQuery('');
          setAdding(true);
        }}
      >
        Add a link
      </Button>
      <Palette
        open={adding}
        onClose={() => setAdding(false)}
        label="Add a link"
        placeholder="Search this project"
        query={query}
        onQuery={setQuery}
        status={found?.failed ? 'Some items could not load.' : undefined}
        emptyText={found ? 'Nothing to link' : 'Loading...'}
        items={free.map((item) => ({
          id: key(item),
          label: item.label,
          detail: KINDS[item.kind].name,
          icon: KINDS[item.kind].icon,
        }))}
        onSelect={(chosen) => {
          const item = free.find((entry) => key(entry) === chosen)!;
          setAdding(false);
          void change(() => addGoalLink(orgId, projectId, id, item.kind, item.refId));
        }}
      />
      <Toast
        open={Boolean(removed)}
        message="Link removed"
        actionLabel={removed ? 'Undo' : undefined}
        onAction={undo}
        onDismiss={() => setRemoved(null)}
      />
    </section>
  );
}
