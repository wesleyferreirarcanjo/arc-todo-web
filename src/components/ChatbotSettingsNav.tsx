import { matchPath, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Select } from 'arc-frontend/react';

const settingsTabs = [
  { to: '/settings/agent-models', label: 'Agent models', end: false },
  { to: '/settings/chatbot', label: 'Chatbot', end: true },
  { to: '/settings/chatbot/testing', label: 'Testing', end: false },
  { to: '/settings/mcp-tools', label: 'MCP Tools', end: false },
  { to: '/settings/storage', label: 'Storage', end: false },
  { to: '/settings/seo', label: 'SEO', end: false },
] as const;

/** Desktop: quiet tab buttons (New · Settings pages 1440). Phone: one "Settings" picker (375). */
export function ChatbotSettingsNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const current = settingsTabs.find(({ to, end }) => matchPath({ path: to, end }, pathname));

  return (
    <>
      <nav className="settings-tabs" aria-label="Settings">
        {settingsTabs.map(({ to, label, end }) => (
          <NavLink key={to} to={to} end={end} data-variant="quiet" className="arc-btn settings-tab">
            {label}
          </NavLink>
        ))}
      </nav>
      <Select
        className="settings-picker"
        label="Settings"
        value={current?.to ?? ''}
        onSelect={(to) => navigate(to)}
        options={settingsTabs.map(({ to, label }) => ({ value: to, label }))}
      />
    </>
  );
}
