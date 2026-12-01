import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setStudioLocale } from '../../i18n/index.js';
import { AppRoutes } from '../../app-shell/routes.js';
import { ShellLayout } from '../../app-shell/shell-layout.js';
import { createStudioTestScope, StudioTestProviders } from '../../../../test/studio-scope.js';
import { worldDraftRecordPath, worldDraftStorageFixture } from '../../../../test/world-draft-storage.js';
import { createWorldDraft } from './world-draft.js';
import { TEST_WORLD_CORE } from './world-core-test-fixtures.js';

const listWorlds = vi.fn<() => Promise<(typeof TEST_WORLD_CORE)[]>>();
let storage: ReturnType<typeof worldDraftStorageFixture>;

function openLibrary(path = '/worlds') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const scope = createStudioTestScope({ storage: storage.storage, realm: { worldCore: { list: listWorlds } } });
  render(<StudioTestProviders scope={scope}><QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[path]}><ShellLayout><AppRoutes /></ShellLayout></MemoryRouter>
  </QueryClientProvider></StudioTestProviders>);
}

beforeEach(async () => {
  await setStudioLocale('en');
  storage = worldDraftStorageFixture();
  listWorlds.mockReset().mockResolvedValue([]);
});

describe('World library user journeys (component contracts)', () => {
  it('distinguishes a Realm failure from an empty library and provides a retry', async () => {
    listWorlds.mockRejectedValueOnce(Object.assign(new Error('offline'), { reasonCode: 'realm-unavailable' }));
    openLibrary();
    expect(await screen.findByRole('heading', { name: 'Your worlds could not be loaded.' })).toBeVisible();
    expect(screen.queryByText('Your first world starts with an idea.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open drafts' })).toHaveAttribute('href', '/worlds?tab=drafts');
    fireEvent.click(screen.getByText('Technical details'));
    expect(screen.getByText(/realm-unavailable\s+offline/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Your first world starts with an idea.' })).toBeVisible();
    expect(listWorlds).toHaveBeenCalledTimes(2);
  });

  it('combines trimmed search with unlisted visibility and resets both filters', async () => {
    listWorlds.mockResolvedValue([
      { ...TEST_WORLD_CORE, id: 'a', core: { ...TEST_WORLD_CORE.core, identity: { name: 'Amber city', summary: 'A city of memories' } } },
      { ...TEST_WORLD_CORE, id: 'b', visibility: 'unlisted', core: { ...TEST_WORLD_CORE.core, identity: { name: 'Blue ocean', summary: 'A floating sea' } } },
    ]);
    openLibrary();
    await screen.findByRole('heading', { name: 'Amber city' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by visibility' }), { target: { value: 'unlisted' } });
    expect(screen.queryByRole('heading', { name: 'Amber city' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Blue ocean' })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  FLOATING  ' } });
    expect(screen.getByRole('heading', { name: 'Blue ocean' })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
    expect(screen.getByRole('heading', { name: 'No worlds match your search.' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByRole('heading', { name: 'Amber city' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Blue ocean' })).toBeVisible();
  });

  it('opens drafts independently of Realm and sorts by update time or name', async () => {
    const older = { ...createWorldDraft('older'), name: 'Alpha', updatedAt: '2026-10-01T08:00:00+08:00' };
    const newer = { ...createWorldDraft('newer'), name: 'Zeta', updatedAt: '2026-10-01T01:00:00Z' };
    for (const draft of [older, newer]) {
      storage.files.set(worldDraftRecordPath(draft.id), { id: draft.id, draft, activityOutbox: [] });
    }
    openLibrary('/worlds?tab=drafts');
    expect((await screen.findAllByRole('heading', { level: 3 })).map(node => node.textContent)).toEqual(['Zeta', 'Alpha']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'name' } });
    expect(screen.getAllByRole('heading', { level: 3 }).map(node => node.textContent)).toEqual(['Alpha', 'Zeta']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search draft names or ideas' }), { target: { value: 'missing' } });
    expect(screen.getByRole('heading', { name: 'No matching drafts.' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByRole('heading', { name: 'Alpha' })).toBeVisible();
    expect(listWorlds).not.toHaveBeenCalled();
  });

  it('does not carry world search into draft navigation', async () => {
    const draft = { ...createWorldDraft('An ocean'), name: 'Sea' };
    storage.files.set(worldDraftRecordPath(draft.id), { id: draft.id, draft, activityOutbox: [] });
    listWorlds.mockResolvedValue([TEST_WORLD_CORE]);
    openLibrary('/worlds?q=missing&visibility=public');
    await screen.findByRole('heading', { name: 'No worlds match your search.' });
    expect(screen.getByRole('link', { name: 'My worlds' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('link', { name: 'Drafts' }));
    expect(screen.getByRole('link', { name: 'Drafts' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('heading', { name: 'Sea' })).toBeVisible();
  });

  it('fills and focuses a seed, then carries the reviewed idea into a draft', async () => {
    openLibrary('/worlds/new?from=drafts');
    expect(await screen.findByRole('link', { name: 'Back to drafts' })).toHaveAttribute('href', '/worlds?tab=drafts');
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'A teahouse between two worlds' }));
    expect(screen.getByRole('textbox')).toHaveValue('A teahouse between two worlds');
    expect(screen.getByRole('textbox')).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Start with a blank page' })).not.toBeInTheDocument();
    const create = screen.getByRole('button', { name: 'Create draft' });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(create);
    expect(await screen.findByRole('heading', { name: 'Untitled world' })).toBeVisible();
    expect(screen.getByDisplayValue('A teahouse between two worlds')).toBeVisible();
    await waitFor(() => expect(storage.document().drafts[0]?.brief).toBe('A teahouse between two worlds'));
    expect(listWorlds).not.toHaveBeenCalled();
  });

  it('keeps both draft creation actions disabled when storage cannot load', async () => {
    storage.storage.assets.list.mockRejectedValue(new Error('storage unavailable'));
    openLibrary('/worlds/new');
    await screen.findByText('Drafts could not be loaded. Retry before starting new work; existing drafts are preserved.');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'My idea' } });
    expect(screen.getByRole('button', { name: 'Create draft' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Start with a blank page' })).toBeDisabled();
    expect(storage.storage.assets.write).not.toHaveBeenCalled();
  });
});
