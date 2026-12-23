import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Button, Checkbox, Field, Notice, Segmented } from 'arc-frontend/react';
import { Modal } from '../Modal';
import { userMessage, WEB_ERROR } from '../../lib/errors/messages';
import {
  agentInstallCommand,
  createAgentServer,
  createSshServer,
} from '../../lib/api/cloud';
import type { CloudServer, CloudServerRole } from '../../types/cloud';

const DEFAULT_MASTER_URL = `ws://${window.location.hostname}:8080/v1/agent/connect`;

type TransportChoice = 'ssh' | 'agent';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: (server: CloudServer) => void;
}

export function AddServerModal({ open, onClose, onCreated }: Props) {
  const [transport, setTransport] = useState<TransportChoice>('ssh');
  const [formName, setFormName] = useState('');
  const [buildMachine, setBuildMachine] = useState(false);
  const [sshHost, setSshHost] = useState('');
  const [sshPort, setSshPort] = useState('22');
  const [sshUser, setSshUser] = useState('root');
  const [sshKey, setSshKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [agentToken, setAgentToken] = useState<string | null>(null);
  const [masterUrl, setMasterUrl] = useState(DEFAULT_MASTER_URL);
  const [copied, setCopied] = useState(false);

  function resetForm() {
    setFormName('');
    setBuildMachine(false);
    setSshHost('');
    setSshPort('22');
    setSshUser('root');
    setSshKey('');
    setFormError(null);
    setTransport('ssh');
  }

  function closeForm() {
    // flushSync so the one-time token is gone from the DOM before the modal
    // closes — it must never linger or be re-rendered.
    flushSync(() => {
      setAgentToken(null);
      resetForm();
    });
    onClose();
  }

  async function handleCreate() {
    if (!formName.trim()) {
      setFormError('Enter a server name.');
      return;
    }
    if (transport === 'ssh' && !sshHost.trim()) {
      setFormError('Enter the SSH host.');
      return;
    }
    if (transport === 'ssh' && !sshKey.trim()) {
      setFormError('Paste the private key.');
      return;
    }
    const role: CloudServerRole = buildMachine ? 'build' : 'target';
    const port = Number.parseInt(sshPort, 10);
    if (transport === 'ssh' && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      setFormError('Port must be between 1 and 65535.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (transport === 'ssh') {
        const server = await createSshServer({
          name: formName.trim(),
          role,
          sshHost: sshHost.trim(),
          sshPort: port,
          sshUser: sshUser.trim() || 'root',
          sshPrivateKey: sshKey,
        });
        onCreated(server);
        closeForm();
      } else {
        const created = await createAgentServer({
          name: formName.trim(),
          role,
        });
        onCreated(created.server);
        setAgentToken(created.agentToken);
        setSshKey('');
        setFormName('');
      }
    } catch (err) {
      setFormError(userMessage(err, WEB_ERROR.CREATE, { thing: 'this server' }));
    } finally {
      setSaving(false);
      // Never keep the private key in component state after submit.
      setSshKey('');
    }
  }

  async function handleCopy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Modal open={open} onClose={closeForm} title="Add server">
      {open && agentToken ? (
        <div className="cloud-agent-once">
          <Field
            label="Master URL"
            value={masterUrl}
            onChange={(event) => setMasterUrl(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="cloud-agent-command">
            {agentInstallCommand(masterUrl, agentToken)}
          </p>
          <Button
            variant="primary"
            onClick={() =>
              void handleCopy(agentInstallCommand(masterUrl, agentToken))
            }
          >
            {copied ? 'Copied' : 'Copy install command'}
          </Button>
          {copied ? (
            <p className="status-message" role="status">
              Copied to clipboard.
            </p>
          ) : null}
          <p className="status-message">
            This token is shown only once. Run the command on the server now —
            after you close this dialog it cannot be recovered.
          </p>
        </div>
      ) : open ? (
        <form
          className="cloud-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          {formError ? <Notice tone="danger" title={formError} /> : null}
          <Segmented
            className="cloud-choice"
            label="Connection type"
            value={transport}
            onSelect={(value) => setTransport(value as TransportChoice)}
            options={[
              { value: 'ssh', label: 'SSH' },
              { value: 'agent', label: 'Agent' },
            ]}
          />
          <Field
            label="Server name"
            value={formName}
            onChange={(event) => setFormName(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Checkbox
            label="Build machine only (never a deploy target)"
            checked={buildMachine}
            onChange={(event) => setBuildMachine(event.target.checked)}
          />
          {transport === 'ssh' ? (
            <>
              <Field
                label="Host"
                value={sshHost}
                onChange={(event) => setSshHost(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <Field
                label="Port"
                type="number"
                value={sshPort}
                onChange={(event) => setSshPort(event.target.value)}
                min={1}
                max={65535}
              />
              <Field
                label="User"
                value={sshUser}
                onChange={(event) => setSshUser(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
              <Field
                label="Private key"
                as="textarea"
                value={sshKey}
                onChange={(event) => setSshKey(event.target.value)}
                rows={6}
                autoComplete="off"
                spellCheck={false}
              />
            </>
          ) : (
            <p className="status-message">
              The agent connects out to the master, so this works for servers
              behind NAT — including a Windows build machine.
            </p>
          )}
          <div className="hub-actions">
            <Button
              type="submit"
              variant="primary"
              disabled={saving}
            >
              {saving
                ? 'Saving…'
                : transport === 'ssh'
                  ? 'Save server'
                  : 'Create agent token'}
            </Button>
          </div>
        </form>
      ) : null}
    </Modal>
  );
}
