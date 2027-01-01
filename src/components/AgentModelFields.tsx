import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, Field, Notice, Select } from 'arc-frontend/react';
import {
  AGENT_TOOLS,
  EFFORTS,
  fetchAgentModels,
  MODEL_NAME,
  saveAgentModels,
  type AgentModel,
  type AgentModelSettings,
  type AgentModelsPatch,
  type AgentTool,
  type Effort,
  type ProjectRef,
} from '../lib/api/agentModels';
import { userMessage, WEB_ERROR } from '../lib/errors/messages';
import { useMotionTransition } from '../lib/motion/useMotionTransition';

/** No model name starts with "+". */
const OTHER = '+other';

/**
 * Model and effort for each AI tool, saved at once. With `project` it edits what the
 * project does differently; without it, what the person uses everywhere.
 */
export function AgentModelFields({ project, heading: Heading = 'h2' }: { project?: ProjectRef; heading?: 'h2' | 'h3' }) {
  const { base } = useMotionTransition();
  const [settings, setSettings] = useState<AgentModelSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Choices on the screen that the API has not answered yet. */
  const [pending, setPending] = useState<AgentModelsPatch>({});
  const [savedTool, setSavedTool] = useState<AgentTool | null>(null);
  const queue = useRef(Promise.resolve());
  const turns = useRef<Partial<Record<AgentTool, number>>>({});
  const { organizationId, projectId } = project ?? {};
  const target = organizationId && projectId ? { organizationId, projectId } : undefined;

  const load = useCallback(() => {
    setLoadError(null);
    fetchAgentModels(organizationId && projectId ? { organizationId, projectId } : undefined).then(
      setSettings,
      (failure: unknown) => {
        console.error('Could not load the agent models', failure);
        setLoadError(userMessage(failure, WEB_ERROR.LOAD, { thing: 'the agent models' }));
      },
    );
  }, [organizationId, projectId]);

  useEffect(load, [load]);

  /** One save at a time, so each answer holds the ones before it. */
  function save(tool: AgentTool, name: string, value: AgentModel | null) {
    const turn = (turns.current[tool] ?? 0) + 1;
    turns.current[tool] = turn;
    setError(null);
    setSavedTool(null);
    setPending((now) => ({ ...now, [tool]: value }));
    queue.current = queue.current.then(async () => {
      try {
        setSettings(await saveAgentModels({ [tool]: value }, target));
        setSavedTool(tool);
      } catch (failure) {
        console.error('Could not save the agent model', failure);
        setError(userMessage(failure, WEB_ERROR.SAVE, { thing: `the ${name} model` }));
      } finally {
        // Without the choice on top, the field shows what the API has.
        if (turns.current[tool] === turn) {
          setPending((now) => {
            const next = { ...now };
            delete next[tool];
            return next;
          });
        }
      }
    });
  }

  if (!settings) {
    return loadError ? (
      <div className="agent-models">
        <Notice tone="danger" title={loadError} />
        <Button onClick={load}>Try again</Button>
      </div>
    ) : (
      <p className="status-message" role="status">
        Loading agent models...
      </p>
    );
  }

  return (
    <motion.div className="agent-models" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={base}>
      {error ? <Notice tone="danger" title={error} /> : null}
      {AGENT_TOOLS.map(({ tool, name, models }) => {
        const choice = pending[tool];
        const own = choice !== undefined ? choice !== null : Boolean(settings.own[tool]);
        const where = project
          ? own
            ? 'Only in this project'
            : 'Same as everywhere'
          : own
            ? 'Your choice'
            : 'Default';
        const state = tool in pending ? 'Saving...' : savedTool === tool ? 'Saved' : null;
        return (
          <ToolFields
            key={tool}
            heading={Heading}
            name={name}
            models={models}
            value={choice ?? settings.effective[tool]}
            where={where}
            state={state}
            reset={own ? (project ? 'Same as everywhere' : 'Use the default') : null}
            onChange={(value) => save(tool, name, value)}
          />
        );
      })}
    </motion.div>
  );
}

interface ToolFieldsProps {
  heading: 'h2' | 'h3';
  name: string;
  models: { value: string; label: string }[];
  value: AgentModel;
  /** Where the value in force comes from. */
  where: string;
  state: string | null;
  /** The words of the way back to the level above, or null when already there. */
  reset: string | null;
  onChange: (value: AgentModel | null) => void;
}

function ToolFields({ heading: Heading, name, models, value, where, state, reset, onChange }: ToolFieldsProps) {
  const { base } = useMotionTransition();
  const [typed, setTyped] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const root = useRef<HTMLElement>(null);
  const headingId = `agent-models-${name.toLowerCase()}`;
  const known = models.some((model) => model.value === value.model);

  /** The control that had the focus is gone, so the model takes it. */
  const focusModel = () => root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
  const closeTyped = () => {
    setTyped(null);
    setInvalid(false);
    focusModel();
  };
  const useTyped = () => {
    const model = (typed ?? '').trim();
    if (!MODEL_NAME.test(model)) {
      setInvalid(true);
      return;
    }
    onChange({ model, effort: value.effort });
    closeTyped();
  };

  return (
    <section ref={root} className="agent-models-tool" aria-labelledby={headingId}>
      <div className="group-label">
        <Heading id={headingId}>{name}</Heading>
        <p className="group-label-count" role="status">
          <span>{where}</span>
          {state ? (
            <motion.span key={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={base}>
              {state}
            </motion.span>
          ) : null}
        </p>
      </div>
      <div className="agent-models-row">
        <Select
          label="Model"
          value={typed === null ? value.model : OTHER}
          options={[
            ...models,
            ...(known ? [] : [{ value: value.model, label: value.model }]),
            { value: OTHER, label: 'Another name' },
          ]}
          onSelect={(model) => {
            setInvalid(false);
            if (model === OTHER) {
              setTyped('');
              return;
            }
            setTyped(null);
            onChange({ model, effort: value.effort });
          }}
        />
        <Select
          label="Effort"
          value={value.effort}
          options={EFFORTS}
          onSelect={(effort) => onChange({ model: value.model, effort: effort as Effort })}
        />
      </div>
      <AnimatePresence initial={false}>
        {typed !== null ? (
          <motion.div
            key="typed"
            className="agent-models-typed"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
          >
            <Field
              label="Model name"
              value={typed}
              maxLength={80}
              autoFocus
              autoCapitalize="none"
              spellCheck={false}
              error={invalid ? 'Use letters, numbers, dots, dashes or underscores.' : undefined}
              onChange={(event) => {
                setTyped(event.target.value);
                setInvalid(false);
              }}
              // The project dialog around this is a form: Enter must not send it.
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  useTyped();
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  closeTyped();
                }
              }}
            />
            <div className="agent-models-actions">
              <Button onClick={useTyped}>Use this name</Button>
              <Button variant="quiet" onClick={closeTyped}>
                Cancel
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {reset ? (
          <motion.div
            key="reset"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={base}
          >
            <Button
              variant="link"
              onClick={() => {
                setTyped(null);
                setInvalid(false);
                focusModel();
                onChange(null);
              }}
            >
              {reset}
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
