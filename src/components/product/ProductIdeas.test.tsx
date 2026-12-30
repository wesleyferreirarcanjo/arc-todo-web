import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { ProductIdeas } from './ProductIdeas';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../lib/api/client', () => ({ apiRequest: request }));
vi.mock('../../lib/auth/tokenStorage', () => ({ getStoredUser: () => ({ id: 'reader' }) }));
vi.mock('../../context/ChatContext', () => ({ useChat: () => ({}) }));

it('keeps a suggestion private until confirmation and reopens the linked task', async () => {
  request.mockResolvedValueOnce([{ id: 'idea', links: {}, draft: { note: 'Show fees', journey: 'Shop',
    role: 'buyer', screen: 'Buy', step: 0, revision: 4, edition: 1, chapter: 'cart' } }])
    .mockResolvedValueOnce({ task: 'one' });
  render(<MemoryRouter><ProductIdeas project="p" user="reader" org="o" map="shop" /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Show fees'));
  fireEvent.click(screen.getByText('New task'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('New task'));
  fireEvent.click(screen.getByText('Create task'));
  expect((await screen.findByText('Open task')).getAttribute('href')).toContain('task=one');
  expect(screen.queryByText('New task')).toBeNull();
  expect(request).toHaveBeenLastCalledWith('/projects/p/product-ideas/shop/idea/promote',
    { method: 'POST', body: { destination: 'task', confirmed: true } });
});
