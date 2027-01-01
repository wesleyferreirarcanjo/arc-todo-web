import { AgentModelFields } from '../components/AgentModelFields';
import { ChatbotSettingsNav } from '../components/ChatbotSettingsNav';
import { SettingsPageShell } from '../components/SettingsPageShell';
import { useAuth } from '../context/AuthContext';
import { useDocumentChrome } from '../hooks/useDocumentChrome';

/** Open to every member; the other settings pages are for administrators, so their tabs are too. */
export function AgentModelsSettingsPage() {
  useDocumentChrome('Agent models');
  const { isAdmin } = useAuth();

  return (
    <SettingsPageShell title="Agent models" subtitle="What your AI agents run on. A project can differ.">
      {isAdmin ? <ChatbotSettingsNav /> : null}
      <AgentModelFields />
    </SettingsPageShell>
  );
}
