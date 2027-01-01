/** The design pages made for a goal, drawn in its window. */
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { IconButton, Select, Toast } from 'arc-frontend/react';
import { addGoalLink, removeGoalLink, type Goal, type GoalLink } from '../../lib/api/goals';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { Picture } from '../discussion/blocks/Picture';

interface DesignPieceProps {
  goal: Goal;
  orgId: string;
  change: (call: () => Promise<unknown>) => Promise<boolean>;
}

export function DesignPiece({ goal, orgId, change }: DesignPieceProps) {
  const { base } = useMotionTransition();
  const [chosen, setChosen] = useState('');
  const [removed, setRemoved] = useState<GoalLink | null>(null);
  const { id, projectId } = goal;
  const pages = (goal.links ?? []).filter((link) => link.kind === 'design');
  // One page at a time: each picture is drawn by the server.
  const page = pages.find((link) => link.refId === chosen) ?? pages[0];

  async function remove(link: GoalLink) {
    if (await change(() => removeGoalLink(orgId, projectId, id, 'design', link.refId))) setRemoved(link);
  }

  function undo() {
    const link = removed!;
    setRemoved(null);
    setChosen(link.refId);
    void change(() => addGoalLink(orgId, projectId, id, 'design', link.refId));
  }

  return (
    <>
      <AnimatePresence initial={false}>
        {page ? (
          <motion.section
            className="goal-part goal-design"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
          >
            <div className="goal-part-head">
              <h3>Design</h3>
              {pages.length > 1 ? (
                <Select
                  label="Design page"
                  hideLabel
                  options={pages.map((link) => ({ value: link.refId, label: link.label }))}
                  value={page.refId}
                  onSelect={setChosen}
                />
              ) : (
                <span>{page.label}</span>
              )}
              <IconButton
                icon="close"
                size="sm"
                variant="quiet"
                label={`Remove link to ${page.label}`}
                onClick={() => void remove(page)}
              />
            </div>
            <Picture
              key={page.refId}
              block={{ id: page.refId, kind: 'picture', design_page_id: page.refId }}
              place={{ orgId, projectId }}
            />
          </motion.section>
        ) : null}
      </AnimatePresence>
      <Toast
        open={Boolean(removed)}
        message="Link removed"
        actionLabel={removed ? 'Undo' : undefined}
        onAction={undo}
        onDismiss={() => setRemoved(null)}
      />
    </>
  );
}
