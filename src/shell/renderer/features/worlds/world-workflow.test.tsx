import { worldDraftStorageFixture } from '../../../../test/world-draft-storage.js';
import { createStudioTestScope, StudioTestProviders } from '../../../../test/studio-scope.js';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setStudioLocale } from '../../i18n/index.js';
import { createWorldDraft, worldCreateInput, draftIssues } from './world-draft.js';
import { parseWorldProposal, generateWorldProposal } from './world-ai.js';
import { WorldDraftPage } from './world-notebook.js';
import { useWorldDrafts, loadWorldDrafts, persistWorldDrafts, removeWorldDraft, getWorldDraftState } from './world-draft-store.js';
import { getStudioClient } from '../../app-shell/studio-platform.js';
import { createCreatorWorldCore } from './world-core-client.js';
import { TEST_WORLD_CORE } from './world-core-test-fixtures.js';

vi.mock('../../app-shell/studio-platform.js', () => ({ getStudioClient: vi.fn() }));
vi.mock('./world-core-client.js', async importOriginal => ({ ...await importOriginal<typeof import('./world-core-client.js')>(), createCreatorWorldCore: vi.fn(), listCreatorWorldRecords: vi.fn(), getWorldCreationEligibility: vi.fn(async () => ({ canCreateWorld: true })) }));

const proposal = {
  name: 'The Glass Tide', summary: 'A coastal city pays for its sea walls with memories.', genre: 'Fantasy', era: 'After the tide',
  setting: 'Only memories freely given can hold back the sea.',
  rules: [{ name: 'The price', statement: 'A memory can only be spent once.' }],
  places: [{ name: 'The exchange', summary: 'A market for remembered lives.' }],
  characters: [{ name: 'Ira', role: 'Wall keeper', summary: 'Keeps the tide away.', desire: 'Recover a lost name.', flaw: 'Afraid to remember.', voice: 'Short, guarded sentences.' }],
  notes: [{ title: 'A limit', detail: 'Memories run out.', suggestion: 'Decide what happens when nobody can pay.' }],
};
let storage = worldDraftStorageFixture().storage;
let studioTestScope = createStudioTestScope();
const execute = vi.fn();

function textResult(text: string, finishReason: 'stop' | 'length' | 'content-filter' = 'stop', traceId = 'trace') {
  return { output: { type: 'text-generate' as const, items: [{ type: 'text' as const, text }], finishReason }, traceId };
}

beforeEach(async () => {
  vi.clearAllMocks();
  await setStudioLocale('en');
  storage = worldDraftStorageFixture().storage;
  studioTestScope = createStudioTestScope();
  vi.mocked(getStudioClient).mockReturnValue({ storage, ai: { scenario: { execute } } } as unknown as ReturnType<typeof getStudioClient>);
  getWorldDraftState(studioTestScope).store.setState({ drafts: [], loaded: true, loading: false, saving: false, error: null });
});

describe('World creation and proposal contracts', () => {
  it('maps reviewed setting, rules and places to typed world fields without creating character sources', () => {
    const draft = { ...createWorldDraft(), ...parseWorldProposal(JSON.stringify(proposal)).content };
    const input = worldCreateInput(draft);
    expect(input.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(input.visibility).toBe('private');
    expect(input.lorebookDeclaration.identityBaseSetting).toBe(proposal.setting);
    expect(input.core.systems[0]?.systemId).toBe(input.lorebookDeclaration.worldRules[0]?.systemRef);
    expect(input.core.scenes[0]?.name).toBe('The exchange');
    expect(input.core.entities).toEqual([]);
    expect(input.lorebookDeclaration.rolePlacements).toEqual([]);
    expect(input.core.authoring.maintainers).toBeUndefined();
  });

  it('rejects incomplete, revision and already-created drafts before a Realm create', () => {
    const draft = createWorldDraft();
    expect(draftIssues(draft)).toEqual(['name', 'summary', 'setting']);
    expect(() => worldCreateInput(draft)).toThrow();
    expect(() => worldCreateInput(createWorldDraft('', TEST_WORLD_CORE))).toThrow();
    expect(() => worldCreateInput({ ...draft, savedWorld: TEST_WORLD_CORE })).toThrow();
  });

  it('rejects malformed and truncated AI output without changing the draft', async () => {
    expect(() => parseWorldProposal('{"name":"Incomplete"}')).toThrow('AI_OUTPUT_INVALID');
    expect(() => parseWorldProposal(JSON.stringify({ ...proposal, characters: [{ name: 'No purpose' }] }))).toThrow();
    const draft = createWorldDraft('A city of memories');
    execute.mockResolvedValue(textResult(JSON.stringify(proposal), 'length', 'trace'));
    await expect(generateWorldProposal(studioTestScope, draft, 'develop', '', 'en')).rejects.toThrow('AI_OUTPUT_TRUNCATED');
    expect(draft.name).toBe('');
    expect(draft.proposal).toBeNull();
  });

  it('carries the creator context through the protected AI client and preserves trace provenance', async () => {
    const draft = createWorldDraft('A city of memories');
    execute.mockResolvedValue(textResult(JSON.stringify(proposal), 'stop', 'real-trace-contract'));
    const result = await generateWorldProposal(studioTestScope, draft, 'develop', 'Give them conflicting goals', 'en');
    expect(execute.mock.calls[0]?.[0].type).toBe('text-generate');
    expect(execute.mock.calls[0]?.[1]).toEqual({ selection: { slotId: 'main' }, signal: studioTestScope.signal });
    expect(execute.mock.calls[0]?.[0].messages[1].text).toContain('A city of memories');
    expect(execute.mock.calls[0]?.[0].messages[0].text).toContain('at most 320 Unicode characters');
    expect(execute.mock.calls[0]?.[0].messages[0].text).toContain('at most 8 world rules');
    expect(execute.mock.calls[0]?.[0].messages[0].text).not.toContain('800');
    expect(result.traceId).toBe('real-trace-contract');
    expect(result.accepted).toEqual([]);
    expect(result.task === 'develop' && result.content.characters[0]?.desire).toBe(proposal.characters[0]?.desire);
  });

  it('rejects a world AI candidate above the source declaration limits', () => {
    expect(() => parseWorldProposal(JSON.stringify({ ...proposal, setting: '界'.repeat(321) }))).toThrow('AI_OUTPUT_INVALID');
    expect(() => parseWorldProposal(JSON.stringify({ ...proposal, setting: 'A'.repeat(318) + '\r\nB' }))).toThrow('AI_OUTPUT_INVALID');
    expect(() => parseWorldProposal(JSON.stringify({ ...proposal, setting: '界'.repeat(320) }))).not.toThrow();
  });

  it('reviews only notes and proposes a cast without requiring regenerated world fields', async () => {
    const draft = { ...createWorldDraft(), ...parseWorldProposal(JSON.stringify(proposal)).content };
    execute.mockResolvedValueOnce(textResult(JSON.stringify({ notes: proposal.notes }), 'stop', 'review-trace'));
    const review = await generateWorldProposal(studioTestScope, draft, 'review', '', 'en');
    expect(review.task).toBe('review');
    expect(review).not.toHaveProperty('content');
    execute.mockResolvedValueOnce(textResult(JSON.stringify({ characters: proposal.characters, notes: [] }), 'stop', 'cast-trace'));
    const cast = await generateWorldProposal(studioTestScope, draft, 'cast', '', 'en');
    expect(cast.task === 'cast' && cast.characters[0]?.name).toBe('Ira');
    expect(cast).not.toHaveProperty('content');
  });

  it('formats an existing candidate only through a separate real AI request contract', async () => {
    const draft = createWorldDraft('A world');
    execute.mockResolvedValueOnce(textResult(JSON.stringify({ characters: proposal.characters, notes: [] }), 'stop', 'format-trace'));
    const candidate = await generateWorldProposal(studioTestScope, draft, 'cast', '', 'en', '{malformed candidate text');
    expect(execute.mock.calls[0]?.[0].messages[1].text).toContain('{malformed candidate text');
    expect(execute.mock.calls[0]?.[0].messages[0].text).toContain('Do not invent missing');
    expect(candidate.traceId).toBe('format-trace');
    expect(draft.characters).toHaveLength(0);
  });

  it('retains an invalid empty-note candidate for explicit AI repair without inventing review findings', async () => {
    const draft = createWorldDraft('A small bookshop');
    const raw = JSON.stringify({ ...proposal, notes: [{ title: '', detail: '', suggestion: '' }] });
    execute.mockResolvedValueOnce(textResult(raw, 'stop', 'invalid-notes'));
    await expect(generateWorldProposal(studioTestScope, draft, 'develop', '', 'en')).rejects.toMatchObject({
      message: 'AI_OUTPUT_INVALID', cause: raw,
    });
    expect(execute).toHaveBeenCalledTimes(1);
    execute.mockResolvedValueOnce(textResult(JSON.stringify({ ...proposal, notes: [] }), 'stop', 'repaired-notes'));
    const result = await generateWorldProposal(studioTestScope, draft, 'develop', '', 'en', raw);
    expect(result.notes).toEqual([]);
    expect(result.task === 'develop' && result.content.name).toBe(proposal.name);
    expect(execute.mock.calls[1]?.[0].messages[0].text).toContain('Omit empty note placeholders');
    expect(execute.mock.calls[1]?.[0].messages[1].text).toContain(raw);
    expect(draft.name).toBe('');
  });
});

describe('Protected draft storage', () => {
  it.each([
    { task: 'develop', accepted: [], notes: [], traceId: 'trace', sourceUpdatedAt: 'now' },
    { task: 'cast', accepted: [], notes: [], characters: [null], traceId: 'trace', sourceUpdatedAt: 'now' },
    { task: 'review', accepted: [], notes: [{ title: {}, detail: 'Issue', suggestion: 'Fix' }], traceId: 'trace', sourceUpdatedAt: 'now' },
  ])('rejects unreadable persisted proposals without overwriting storage: $task', async invalidProposal => {
    getWorldDraftState(studioTestScope).store.setState({ loaded: false });
    storage.readJson.mockResolvedValue({ value: { drafts: [{ ...createWorldDraft(), proposal: invalidProposal }], activityOutbox: [] } });
    await loadWorldDrafts(studioTestScope);
    expect(getWorldDraftState(studioTestScope).store.getState().loaded).toBe(false);
    expect(getWorldDraftState(studioTestScope).store.getState().error).toContain('unreadable');
    await expect(persistWorldDrafts(studioTestScope)).rejects.toThrow();
    expect(storage.assets.write).not.toHaveBeenCalled();
  });

  it('loads complete persisted proposals without changing their content or identities', async () => {
    const draft = createWorldDraft('A city of memories');
    draft.proposal = { ...parseWorldProposal(JSON.stringify(proposal)), task: 'develop', traceId: 'trace', sourceUpdatedAt: draft.updatedAt, accepted: [] };
    getWorldDraftState(studioTestScope).store.setState({ loaded: false });
    storage.readJson.mockResolvedValue({ value: { drafts: [draft], activityOutbox: [] } });
    await loadWorldDrafts(studioTestScope);
    expect(getWorldDraftState(studioTestScope).store.getState().loaded).toBe(true);
    expect(getWorldDraftState(studioTestScope).store.getState().drafts).toEqual([draft]);
  });

  it('does not overwrite unread or corrupt draft storage', async () => {
    getWorldDraftState(studioTestScope).store.setState({ loaded: false });
    storage.readJson.mockResolvedValue({ value: { broken: true } });
    await loadWorldDrafts(studioTestScope);
    expect(getWorldDraftState(studioTestScope).store.getState().loaded).toBe(false);
    await expect(persistWorldDrafts(studioTestScope)).rejects.toThrow();
    expect(storage.assets.write).not.toHaveBeenCalled();
  });

  it('distinguishes a missing file from a transport failure', async () => {
    getWorldDraftState(studioTestScope).store.setState({ loaded: false });
    storage.readJson.mockRejectedValue({ reasonCode: 'not-found' });
    await loadWorldDrafts(studioTestScope);
    expect(getWorldDraftState(studioTestScope).store.getState().loaded).toBe(true);
    getWorldDraftState(studioTestScope).store.setState({ loaded: false });
    storage.assets.list.mockRejectedValue(new Error('transport unavailable'));
    await loadWorldDrafts(studioTestScope);
    expect(getWorldDraftState(studioTestScope).store.getState().loaded).toBe(false);
  });

  it('preserves in-memory work and exposes write failure', async () => {
    const draft = createWorldDraft('Keep my work');
    getWorldDraftState(studioTestScope).store.setState({ drafts: [draft] });
    storage.assets.write.mockRejectedValue(new Error('storage unavailable'));
    await expect(persistWorldDrafts(studioTestScope)).rejects.toThrow('storage unavailable');
    expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.brief).toBe('Keep my work');
    expect(getWorldDraftState(studioTestScope).store.getState().error).toBe('storage unavailable');
  });

  it('restores a draft when its deletion cannot be persisted', async () => {
    const draft = createWorldDraft('Keep on failed deletion');
    getWorldDraftState(studioTestScope).store.setState({ drafts: [draft] });
    storage.assets.write.mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(removeWorldDraft(studioTestScope, draft.id)).rejects.toThrow();
    expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.id).toBe(draft.id);
  });
});

function renderDraft(draft: ReturnType<typeof createWorldDraft>, chapter = 'overview') {
  getWorldDraftState(studioTestScope).store.setState({ drafts: [draft] });
  return render(<StudioTestProviders scope={studioTestScope}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter initialEntries={[`/drafts/${draft.id}?chapter=${chapter}`]}><Routes><Route path="/drafts/:draftId" element={<WorldDraftPage />} /></Routes></MemoryRouter></QueryClientProvider></StudioTestProviders>);
}

describe('Creator review interaction', () => {
  it('opens the main slot on a missing configuration without replaying the world request or replacing the draft', async () => {
    const draft = { ...createWorldDraft(), brief: 'A city held up by memories.' };
    const shell = Object.assign(document.createElement('nimi-shell'), { openCenter: vi.fn() });
    document.body.append(shell);
    try {
      execute.mockRejectedValueOnce(Object.assign(new Error('Missing text model'), { reasonCode: 'ai-config-not-found' }));
      renderDraft(draft);
      const instruction = screen.getByLabelText('What would you like to work on?');
      fireEvent.change(instruction, { target: { value: 'Introduce a river' } });
      fireEvent.click(screen.getByRole('button', { name: 'Develop the world' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Choose text model' }));
      expect(shell.openCenter).toHaveBeenCalledWith({ section: 'models', slotId: 'main' });
      const change = (slotId: string, posture: string) => act(() => {
        shell.dispatchEvent(new CustomEvent('nimi:slot-change', {
          detail: { slotId, slot: { slotId, source: posture === 'not-configured' ? 'unset' : 'local', posture } },
        }));
      });
      const choose = () => screen.queryByRole('button', { name: 'Choose text model' });
      change('voice', 'local-configured');
      expect(choose()).toBeInTheDocument();
      change('main', 'local-configured');
      expect(choose()).toBeNull();
      expect(screen.getByText('Text model updated. You can try again.')).toBeInTheDocument();
      expect(screen.getByText('Missing text model')).toBeInTheDocument();
      change('main', 'not-configured');
      fireEvent.click(choose()!);
      expect(shell.openCenter).toHaveBeenCalledTimes(2);
      change('main', 'blocked');
      expect(choose()).toBeInTheDocument();
      change('main', 'local-configured');
      expect(instruction).toHaveValue('Introduce a river');
      expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.brief).toBe(draft.brief);
      expect(execute).toHaveBeenCalledOnce();
      execute.mockResolvedValueOnce(textResult(JSON.stringify(proposal)));
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByRole('button', { name: 'Use name & summary' });
      expect(execute).toHaveBeenCalledTimes(2);
    } finally {
      shell.remove();
    }
  });

  it('gates coauthor AI actions on demand via requireNimiRuntime without losing draft or showing redundant error', async () => {
    const draft = { ...createWorldDraft(), brief: 'A city held up by memories.' };
    const requireRuntime = vi.fn(() => ({
      ok: false as const,
      reason: 'slot-unconfigured' as const,
      reasonCode: 'NIMI_CONNECTION_REQUIRED' as const,
      prompted: true,
      slotId: 'main',
    }));
    const shell = Object.assign(document.createElement('nimi-shell'), {
      ready: true,
      scope: null,
      getSlotState: vi.fn(() => null),
      refreshSlot: vi.fn(async () => undefined),
      requireRuntime,
      openCenter: vi.fn(),
    });
    document.body.append(shell);
    try {
      renderDraft(draft);
      const instruction = screen.getByLabelText('What would you like to work on?');
      fireEvent.change(instruction, { target: { value: 'Add a lighthouse' } });
      fireEvent.click(screen.getByRole('button', { name: 'Develop the world' }));
      await waitFor(() => expect(requireRuntime).toHaveBeenCalledWith(expect.objectContaining({ action: 'ai', slotId: 'main' })));
      expect(execute).not.toHaveBeenCalled();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(instruction).toHaveValue('Add a lighthouse');
      expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.brief).toBe(draft.brief);
    } finally {
      shell.remove();
    }
  });

  it('locks proposal undo while the reviewed world is being saved', async () => {
    const draft = { ...createWorldDraft(), ...parseWorldProposal(JSON.stringify(proposal)).content };
    draft.proposal = { ...parseWorldProposal(JSON.stringify(proposal)), task: 'develop', traceId: 'trace', sourceUpdatedAt: draft.updatedAt, accepted: [] };
    let finishSave!: (world: typeof TEST_WORLD_CORE) => void;
    vi.mocked(createCreatorWorldCore).mockReturnValueOnce(new Promise(resolve => { finishSave = resolve; }));
    renderDraft(draft, 'review');
    fireEvent.click(screen.getByRole('button', { name: 'Use name & summary' }));
    expect(screen.getByRole('button', { name: 'Undo last addition' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create in Realm' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Create in Realm' }));
    await waitFor(() => expect(createCreatorWorldCore).toHaveBeenCalledOnce());
    const locked = screen.getByRole('button', { name: 'Undo last addition' });
    const submittedDraft = getWorldDraftState(studioTestScope).store.getState().drafts[0];
    fireEvent.click(locked);
    const unchanged = getWorldDraftState(studioTestScope).store.getState().drafts[0] === submittedDraft;
    const disabled = locked.hasAttribute('disabled');
    await act(async () => { finishSave({ ...TEST_WORLD_CORE, id: draft.id }); });
    await act(async () => { await persistWorldDrafts(studioTestScope); });
    expect(disabled).toBe(true);
    expect(unchanged).toBe(true);
    expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.savedWorld?.id).toBe(draft.id);
  });

  it('reports a completed review with no specific findings without claiming world readiness', () => {
    const draft = createWorldDraft('A city of memories');
    draft.proposal = { task: 'review', notes: [], traceId: 'trace', sourceUpdatedAt: draft.updatedAt, accepted: [] };
    renderDraft(draft);
    expect(screen.getByText('This review is complete and proposed no specific changes. Next, you can ask AI to examine a particular rule or relationship.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use name & summary' })).not.toBeInTheDocument();
  });
  it('keeps AI proposals separate until a creator adopts them and supports undo', async () => {
    const draft = createWorldDraft('A city of memories');
    draft.proposal = { ...parseWorldProposal(JSON.stringify(proposal)), task: 'develop', traceId: 'trace', sourceUpdatedAt: draft.updatedAt, accepted: [] };
    renderDraft(draft);
    expect(screen.getByLabelText('World name')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Use name & summary' }));
    expect(screen.getByLabelText('World name')).toHaveValue('The Glass Tide');
    fireEvent.click(screen.getByRole('button', { name: 'Undo last addition' }));
    expect(screen.getByLabelText('World name')).toHaveValue('');
    await act(async () => { await persistWorldDrafts(studioTestScope); });
  });

  it('requires human review and a canonical response before showing Realm success', async () => {
    const draft = { ...createWorldDraft(), ...parseWorldProposal(JSON.stringify(proposal)).content };
    vi.mocked(createCreatorWorldCore).mockRejectedValueOnce(new Error('Realm unavailable'));
    renderDraft(draft, 'review');
    expect(screen.getByRole('button', { name: 'Create in Realm' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Create in Realm' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Create in Realm' }));
    await screen.findByText('The world was not saved to Realm. Your draft is preserved. Check the details and retry.');
    expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.savedWorld).toBeNull();
    vi.mocked(createCreatorWorldCore).mockResolvedValueOnce({ ...TEST_WORLD_CORE, id: draft.id });
    fireEvent.click(screen.getByRole('button', { name: 'Create in Realm' }));
    await waitFor(() => expect(getWorldDraftState(studioTestScope).store.getState().drafts[0]?.savedWorld?.id).toBe(draft.id));
    await act(async () => { await persistWorldDrafts(studioTestScope); });
  });
});
