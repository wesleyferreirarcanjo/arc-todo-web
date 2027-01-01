import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { ChatbotSettingsNav } from './ChatbotSettingsNav';
import { SettingsPageShell } from './SettingsPageShell';

afterEach(cleanup);

const LABELS = ['Agent models', 'Chatbot', 'Testing', 'MCP Tools', 'Storage', 'SEO'] as const;

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderNav(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SettingsPageShell title="Chatbot Settings" subtitle="Configure the provider.">
        <ChatbotSettingsNav />
      </SettingsPageShell>
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe('ChatbotSettingsNav', () => {
  it('renders six Settings chips and marks the active route with aria-current', () => {
    renderNav('/settings/mcp-tools');

    const nav = screen.getByRole('navigation', { name: 'Settings' });
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([...LABELS]);
    expect(nav).toContainElement(links[0]);

    expect(screen.getByRole('link', { name: 'MCP Tools' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Chatbot' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('link', { name: 'Testing' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('keeps Chatbot inactive on the nested Testing route', () => {
    renderNav('/settings/chatbot/testing');

    expect(screen.getByRole('link', { name: 'Testing' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Chatbot' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('uses the shared page-shell header with tight density', () => {
    const { container } = renderNav('/settings/chatbot');
    expect(container.querySelector('.page-shell')).toHaveClass('is-tight-page');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Chatbot Settings' }),
    ).toBeInTheDocument();
  });

  it('offers a Settings picker (phone) that shows the current page and navigates', async () => {
    const user = userEvent.setup();
    renderNav('/settings/chatbot/testing');

    const picker = screen.getByRole('combobox', { name: /^Settings/ });
    expect(picker).toHaveTextContent('Testing');

    await user.click(picker);
    await user.click(screen.getByRole('option', { name: 'Storage' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/settings/storage');
  });
});
