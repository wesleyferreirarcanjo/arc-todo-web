import { Button, Field, Select } from 'arc-frontend/react';
import { motion } from 'framer-motion';
import { useMotionTransition } from '../lib/motion/useMotionTransition';

const labels = { preparation: 'Preparation', stoppingPoint: 'Stopping point', humanDecision: 'Human decision',
  acceptanceCriteria: 'Acceptance criteria', continuation: 'Continuation' };
type Step = { id: string } & Record<keyof typeof labels, string>;
export type ReviewWorkflow = {
  workflowId: 'manual' | 'fictional-inbox';
  revision: 'manual-v1' | 'postinfinito-inbox-v1';
  steps: Step[];
};

const manual = (n: number): Step => ({ id: 'step-' + n, preparation: '', stoppingPoint: '',
  humanDecision: '', acceptanceCriteria: '', continuation: '' });
const inboxPlan: ReviewWorkflow = {
  workflowId: 'fictional-inbox', revision: 'postinfinito-inbox-v1',
  steps: [
    { id: 'priority', preparation: 'Open the fictional Inbox.', stoppingPoint: 'The conversations are visible.',
      humanDecision: 'Is it clear which conversation needs attention first?',
      acceptanceCriteria: 'A visual cue supports the choice.', continuation: 'Check discoverability.' },
    { id: 'discovery', preparation: 'Keep the Inbox open.', stoppingPoint: 'The reviewer finds automatic replies or gets stuck.',
      humanDecision: 'Were automatic replies easy to find?', acceptanceCriteria: 'The reviewer finds them without hints.',
      continuation: 'Finish the review.' },
  ],
};

export function ReviewWorkflowFields({ value, onChange, inbox }: {
  value: ReviewWorkflow | null; onChange: (next: ReviewWorkflow | null) => void; inbox: boolean;
}) {
  const { fast } = useMotionTransition();
  const options = [{ value: 'none', label: 'None' }, { value: 'manual', label: 'Manual review' }];
  if (inbox) options.push({ value: 'fictional-inbox', label: 'Inbox with fictional data' });
  return <>
    <Select label="Review workflow" value={value?.workflowId ?? 'none'} options={options}
      onSelect={id => onChange(id === 'none' ? null : id === 'manual'
        ? { workflowId: 'manual', revision: 'manual-v1', steps: [manual(1)] } : inboxPlan)} />
    {value && <motion.div key={value.workflowId} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
      <p className="subtitle">Browser access requires separate approval. All task metadata shares a 16,384-character limit.</p>
      {value.steps.map((step, i) => <motion.div key={step.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
        <h3>Step {i + 1}</h3>
        {(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
          <Field key={key} label={labels[key]} required maxLength={500} type="text" value={step[key]}
            onChange={event => onChange({ ...value, steps: value.steps.map(s => s === step
              ? { ...s, [key]: event.target.value } : s) })} />)}
      </motion.div>)}
      {value.workflowId === 'manual' && <div className="form-row">
        {value.steps.length < 10 && <Button type="button"
          onClick={() => onChange({ ...value, steps: [...value.steps, manual(value.steps.length + 1)] })}>Add step</Button>}
        {value.steps.length > 1 && <Button type="button" variant="quiet"
          onClick={() => onChange({ ...value, steps: value.steps.slice(0, -1) })}>Remove last step</Button>}
      </div>}
    </motion.div>}
  </>;
}
