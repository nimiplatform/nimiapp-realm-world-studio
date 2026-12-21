import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NimiAppSessionSnapshot, NimiShellElement, NimiShellEvents } from '@nimiplatform/app-shell';
import { createStudioTestScope } from '../../test/studio-scope.js';
import { worldDraftStorageFixture } from '../../test/world-draft-storage.js';
import { setStudioLocale } from './i18n/index.js';
import {
  App,
  EMPTY_SHELL_STATE,
  REVOKED_SHELL_STATE,
  reduceShellScopeChange,
  resolveShellState,
} from './App.js';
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

describe('0.27 shell scope state reducer', () => {
  it('handles retained transient-disconnect, manual-disconnect, revocation latch, and explicit signed-out reset', () => {
    const { scope } = makeScope('acct-a');
    const connectedSnap = makeSnapshot({
      identity: { status: 'signed-in', user: { displayName: 'Alice', accountId: 'acct-a' }, viewKey: 'acct-a', signal: scope.signal },
      runtime: { status: 'connected', scope },
      webView: { viewKey: 'acct-a', scope },
    });
    const shell = { snapshot: connectedSnap, scope } as unknown as NimiShellElement;

    const connected = resolveShellState(shell, false);
    expect(connected).toEqual({ scope, viewKey: 'acct-a', connected: true, revokedLatch: false });

    // Transient disconnect retains viewKey with null live scope
    const transient = reduceShellScopeChange(
      connected,
      { scope: null, viewKey: 'acct-a', retained: true, reason: 'transient-disconnect' },
      { snapshot: makeSnapshot({ identity: connectedSnap.identity, runtime: { status: 'recovering' }, webView: { viewKey: 'acct-a', scope: null } }), scope: null } as unknown as NimiShellElement,
    );
    expect(transient).toEqual({ scope: null, viewKey: 'acct-a', connected: false, revokedLatch: false });

    // Manual disconnect clears viewKey (retained: false)
    const manual = reduceShellScopeChange(
      connected,
      { scope: null, viewKey: null, retained: false, reason: 'manual-disconnect' },
      { snapshot: makeSnapshot({ identity: connectedSnap.identity, runtime: { status: 'disconnected', reason: 'manual-disconnect' }, webView: null }), scope: null } as unknown as NimiShellElement,
    );
    expect(manual).toEqual(EMPTY_SHELL_STATE);

    // Revocation latches revokedLatch
    const revoked = reduceShellScopeChange(
      connected,
      { scope: null, viewKey: null, retained: false, reason: 'revoked' },
      { snapshot: makeSnapshot({ identity: { status: 'signed-out' }, runtime: { status: 'disconnected' }, issue: { area: 'runtime', message: 'Paused', reasonCode: 'RUNTIME_CLIENT_SOURCE_PAUSED' } }), scope: null } as unknown as NimiShellElement,
    );
    expect(revoked).toEqual(REVOKED_SHELL_STATE);

    // Non-explicit signed-out snapshot keeps revokedLatch latched
    const stillLatched = resolveShellState(
      { snapshot: makeSnapshot({ identity: { status: 'signed-out' }, runtime: { status: 'disconnected' } }), scope: null } as unknown as NimiShellElement,
      true,
    );
    expect(stillLatched).toEqual(REVOKED_SHELL_STATE);

    // Retained webView must NOT revive while revokedLatch is active
    const blockedRetain = resolveShellState(
      { snapshot: makeSnapshot({ identity: connectedSnap.identity, runtime: { status: 'recovering' }, webView: { viewKey: 'acct-a', scope: null } }), scope: null } as unknown as NimiShellElement,
      true,
    );
    expect(blockedRetain).toEqual(REVOKED_SHELL_STATE);

    // Explicit signed-out via scope-change clears revokedLatch
    const clearedByEvent = reduceShellScopeChange(
      REVOKED_SHELL_STATE,
      { scope: null, viewKey: null, retained: false, reason: 'signed-out' },
      { snapshot: makeSnapshot({ identity: { status: 'signed-out' }, runtime: { status: 'disconnected', reason: 'signed-out' } }), scope: null } as unknown as NimiShellElement,
    );
    expect(clearedByEvent).toEqual(EMPTY_SHELL_STATE);

    // Explicit signed-out via state-change snapshot ALSO clears revokedLatch (even when scope/viewKey stayed null)
    const clearedBySnapshot = resolveShellState(
      { snapshot: makeSnapshot({ identity: { status: 'signed-out' }, runtime: { status: 'disconnected', reason: 'signed-out' } }), scope: null } as unknown as NimiShellElement,
      true,
    );
    expect(clearedBySnapshot).toEqual(EMPTY_SHELL_STATE);
  });

  it('does not retain webView when snapshot reports manual-disconnect', () => {
    const { scope } = makeScope('acct-a');
    const snap = makeSnapshot({
      identity: { status: 'signed-in', user: { displayName: 'Alice', accountId: 'acct-a' }, viewKey: 'acct-a', signal: scope.signal },
      runtime: { status: 'disconnected', reason: 'manual-disconnect' },
      webView: { viewKey: 'acct-a', scope: null },
    });
    expect(resolveShellState({ snapshot: snap, scope: null } as unknown as NimiShellElement, false)).toEqual(EMPTY_SHELL_STATE);
  });
});

describe('App lifecycle with <nimi-shell> 0.27 events', () => {
  beforeEach(async () => {
    await setStudioLocale('en');
    history.replaceState(history.state, '', location.pathname + location.search);
  });

  afterEach(() => {
    cleanup();
    document.querySelectorAll('nimi-shell').forEach((node) => node.remove());
    history.replaceState(history.state, '', location.pathname + location.search);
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
      issue: { area: 'runtime', message: 'Paused', reasonCode: 'RUNTIME_CLIENT_SOURCE_PAUSED' },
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
