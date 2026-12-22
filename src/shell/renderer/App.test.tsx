import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppSessionSnapshot, NimiShellElement, NimiShellEvents } from '@nimiplatform/app-shell';
import { createStudioTestScope } from '../../test/studio-scope.js';
import { worldDraftStorageFixture } from '../../test/world-draft-storage.js';
import { setStudioLocale } from './i18n/index.js';
import { App } from './App.js';
import type { StudioScope } from './app-shell/studio-scope.js';
import { getWorldDraftState } from './features/worlds/world-draft-store.js';

function makeScope(viewKey: string) {
  const { storage, document: draftDoc } = worldDraftStorageFixture();
  const onOpenRequest = vi.fn(() => ({ stop: vi.fn(async () => undefined) }));
  const listWorlds = vi.fn(async () => []);
  const controller = new AbortController();
  const base = createStudioTestScope({
    storage,
    realm: { worldCore: { list: listWorlds } },
    activity: { put: vi.fn(async () => ({ changed: true })), onOpenRequest },
  });
  const scope: StudioScope = {
    ...base,
    viewKey,
    signal: controller.signal,
  };
  return { scope, storage, draftDoc, onOpenRequest, listWorlds, controller };
}

function makeSnapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-out' },
    runtime: { status: 'disconnected' },
    busy: 'none',
    issue: null,
    pendingRevocation: false,
    revoked: false,
    view: null,
    webView: null,
    ...overrides,
  };
}

function createMockShell(initialSnapshot: NimiAppSessionSnapshot, initialScope: StudioScope | null = null) {
  const element = document.createElement('nimi-shell') as NimiShellElement & {
    ready: boolean;
    scope: StudioScope | null;
    snapshot: NimiAppSessionSnapshot;
    openCenter: ReturnType<typeof vi.fn>;
  };
  Object.defineProperty(element, 'ready', { value: true, writable: true, configurable: true });
  Object.defineProperty(element, 'scope', { value: initialScope, writable: true, configurable: true });
  Object.defineProperty(element, 'snapshot', { value: initialSnapshot, writable: true, configurable: true });
  Object.defineProperty(element, 'openCenter', { value: vi.fn(), writable: true, configurable: true });
  document.body.append(element);
  return element;
}

describe('App lifecycle with <nimi-shell> 0.28 events', () => {
  beforeEach(async () => {
    await setStudioLocale('en');
    history.replaceState(history.state, '', location.pathname + location.search);
  });

  afterEach(() => {
    cleanup();
    document.querySelectorAll('nimi-shell').forEach((node) => node.remove());
    history.replaceState(history.state, '', location.pathname + location.search);
  });

  it('requires an admitted view on first mount and retires it on manual disconnect', async () => {
    const { scope } = makeScope('connection-1');
    const identity = { status: 'signed-in' as const, user: null, viewKey: 'identity-1', signal: new AbortController().signal };
    const shell = createMockShell(makeSnapshot({ identity }));
    render(<App />);
    expect(screen.queryByRole('heading', { name: 'My worlds' })).not.toBeInTheDocument();
    const publish = (snapshot: NimiAppSessionSnapshot) => act(() => {
      shell.snapshot = snapshot;
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot } }));
    });
    publish(makeSnapshot({ identity, runtime: { status: 'connected', scope }, view: { viewKey: scope.viewKey, scope } }));
    await screen.findByRole('heading', { name: 'My worlds' });
    publish(makeSnapshot({ identity, runtime: { status: 'disconnected', reason: 'manual-disconnect' } }));
    expect(screen.queryByRole('heading', { name: 'My worlds' })).not.toBeInTheDocument();
  });

  it('preserves mounted workspace across retained transient disconnect, resumes on reconnect, and clears state on cross-account viewKey switch', async () => {
    const first = makeScope('acct-a');
    const second = makeScope('acct-a');
    const accountB = makeScope('acct-b');

    const signedInA = { status: 'signed-in' as const, user: { displayName: 'Alice', accountId: 'acct-a' }, viewKey: 'acct-a', signal: first.scope.signal };
    const shell = createMockShell(
      makeSnapshot({
        identity: signedInA,
        runtime: { status: 'connected', scope: first.scope },
        view: { viewKey: 'acct-a', scope: first.scope },
        webView: { viewKey: 'acct-a', scope: first.scope },
      }),
      first.scope,
    );

    render(<App />);
    await screen.findByRole('heading', { name: 'My worlds' });
    expect(shell.openCenter).not.toHaveBeenCalled();
    expect(first.onOpenRequest).toHaveBeenCalledTimes(1);

    // Put an unsaved draft into account A's mounted session and navigate hash
    history.replaceState(history.state, '', `${location.pathname}${location.search}#/worlds?tab=drafts`);

    // Simulate transient disconnect (retained: true)
    first.controller.abort();
    shell.scope = null;
    shell.snapshot = makeSnapshot({
      identity: signedInA,
      runtime: { status: 'recovering' },
      view: { viewKey: 'acct-a', scope: null },
      webView: { viewKey: 'acct-a', scope: null },
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent<NimiShellEvents['nimi:scope-change']['detail']>('nimi:scope-change', {
        detail: { scope: null, viewKey: 'acct-a', retained: true, reason: 'transient-disconnect' },
      }));
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    // Workspace stays mounted during retained transient disconnect!
    expect(screen.getByRole('heading', { name: 'My worlds' })).toBeInTheDocument();

    // Reconnect same account with fresh scope -> re-registers activity open handler on new live client
    shell.scope = second.scope;
    shell.snapshot = makeSnapshot({
      identity: { ...signedInA, signal: second.scope.signal },
      runtime: { status: 'connected', scope: second.scope },
      view: { viewKey: 'acct-a', scope: second.scope },
      webView: { viewKey: 'acct-a', scope: second.scope },
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent<NimiShellEvents['nimi:scope-change']['detail']>('nimi:scope-change', {
        detail: { scope: second.scope, viewKey: 'acct-a', retained: true, reason: 'connected' },
      }));
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    await waitFor(() => expect(second.onOpenRequest).toHaveBeenCalledTimes(1));

    // Switch directly to a different account viewKey -> old session unmounts, hash resets, new account mounts cleanly
    const signedInB = { status: 'signed-in' as const, user: { displayName: 'Bob', accountId: 'acct-b' }, viewKey: 'acct-b', signal: accountB.scope.signal };
    shell.scope = accountB.scope;
    shell.snapshot = makeSnapshot({
      identity: signedInB,
      runtime: { status: 'connected', scope: accountB.scope },
      view: { viewKey: 'acct-b', scope: accountB.scope },
      webView: { viewKey: 'acct-b', scope: accountB.scope },
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent<NimiShellEvents['nimi:scope-change']['detail']>('nimi:scope-change', {
        detail: { scope: accountB.scope, viewKey: 'acct-b', retained: false, reason: 'connected' },
      }));
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    await waitFor(() => expect(accountB.onOpenRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(accountB.listWorlds).toHaveBeenCalledTimes(1));
    expect(location.hash).not.toContain('tab=drafts');
  });

  it('retires private workspace on revocation and clears revokedLatch on explicit sign-out', async () => {
    const first = makeScope('acct-a');
    const second = makeScope('acct-a');
    const signedInA = { status: 'signed-in' as const, user: { displayName: 'Alice', accountId: 'acct-a' }, viewKey: 'acct-a', signal: first.scope.signal };
    const shell = createMockShell(
      makeSnapshot({
        identity: signedInA,
        runtime: { status: 'connected', scope: first.scope },
        view: { viewKey: 'acct-a', scope: first.scope },
        webView: { viewKey: 'acct-a', scope: first.scope },
      }),
      first.scope,
    );

    render(<App />);
    await screen.findByRole('heading', { name: 'My worlds' });

    // Revoke session
    shell.scope = null;
    shell.snapshot = makeSnapshot({
      identity: { status: 'signed-out' },
      runtime: { status: 'disconnected' },
      revoked: true,
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent('nimi:revoked', { detail: { reasonCode: 'RUNTIME_CLIENT_SOURCE_PAUSED' } }));
      shell.dispatchEvent(new CustomEvent<NimiShellEvents['nimi:scope-change']['detail']>('nimi:scope-change', {
        detail: { scope: null, viewKey: null, retained: false, reason: 'revoked' },
      }));
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    expect(screen.queryByRole('heading', { name: 'My worlds' })).not.toBeInTheDocument();

    // Explicit sign-out clears revokedLatch
    shell.snapshot = makeSnapshot({
      identity: { status: 'signed-out' },
      runtime: { status: 'disconnected', reason: 'signed-out' },
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    // Reconnecting cleanly works after explicit sign-out
    shell.scope = second.scope;
    shell.snapshot = makeSnapshot({
      identity: { ...signedInA, signal: second.scope.signal },
      runtime: { status: 'connected', scope: second.scope },
      view: { viewKey: 'acct-a', scope: second.scope },
      webView: { viewKey: 'acct-a', scope: second.scope },
    });
    act(() => {
      shell.dispatchEvent(new CustomEvent<NimiShellEvents['nimi:scope-change']['detail']>('nimi:scope-change', {
        detail: { scope: second.scope, viewKey: 'acct-a', retained: false, reason: 'connected' },
      }));
      shell.dispatchEvent(new CustomEvent('nimi:state-change', { detail: { snapshot: shell.snapshot } }));
    });

    await screen.findByRole('heading', { name: 'My worlds' });
    expect(second.onOpenRequest).toHaveBeenCalledTimes(1);
    expect(getWorldDraftState(second.scope).sessionEnded).toBe(false);
  });
});
