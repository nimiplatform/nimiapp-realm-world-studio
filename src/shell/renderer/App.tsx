import { useEffect, useRef, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getNimiShell,
  waitForNimiShell,
  type NimiShellElement,
  type NimiShellEvents,
} from '@nimiplatform/app-shell';
import { LoadingSkeleton, NimiToaster, TooltipProvider } from '@nimiplatform/kit/ui';
import { ShellErrorBoundary } from '@nimiplatform/kit/telemetry/error-boundary';
import { AppRoutes } from './app-shell/routes.js';
import { ShellLayout } from './app-shell/shell-layout.js';
import { StudioScopeProvider, type StudioScope } from './app-shell/studio-scope.js';
import { createStudioQueryClient } from './infra/query-client.js';
import { WorldActivityBridge } from './features/worlds/world-activity-bridge.js';
import { endWorldDraftSession, resumeWorldDraftAutosave } from './features/worlds/world-draft-store.js';
import { endCharacterDraftSession, resumeCharacterDraftAutosave } from './features/worlds/character-draft-store.js';

const REVOCATION_REASON_CODES = new Set([
  'RUNTIME_CLIENT_SOURCE_PAUSED',
  'RUNTIME_CLIENT_NOT_ADMITTED',
  'SOURCE_NOT_ALLOWED',
  'RUNTIME_CLIENT_CONTEXT_INVALID',
  'PRIMARY_RUNTIME_BINDING_CHANGED',
  'RUNTIME_CLIENT_SOURCE_CHANGED',
]);

export type ShellScopeState = {
  readonly scope: StudioScope | null;
  readonly viewKey: string | null;
  readonly connected: boolean;
  readonly revokedLatch: boolean;
};

export const EMPTY_SHELL_STATE: ShellScopeState = Object.freeze({
  scope: null,
  viewKey: null,
  connected: false,
  revokedLatch: false,
});

export const REVOKED_SHELL_STATE: ShellScopeState = Object.freeze({
  scope: null,
  viewKey: null,
  connected: false,
  revokedLatch: true,
});

const DISCONNECTED_SIGNAL = (() => {
  const controller = new AbortController();
  controller.abort(new DOMException('Reconnecting to Nimi Runtime', 'AbortError'));
  return controller.signal;
})();

function sameShellState(prev: ShellScopeState, next: ShellScopeState): boolean {
  return (
    prev.scope === next.scope
    && prev.viewKey === next.viewKey
    && prev.connected === next.connected
    && prev.revokedLatch === next.revokedLatch
  );
}

function isSnapshotRevoked(shell: NimiShellElement | null): boolean {
  const snap = shell?.snapshot;
  if (!snap) return false;
  return snap.pendingRevocation || REVOCATION_REASON_CODES.has(snap.issue?.reasonCode ?? '');
}

function isSnapshotExplicitSignedOut(shell: NimiShellElement | null): boolean {
  const snap = shell?.snapshot;
  if (!snap) return false;
  return (
    snap.identity.status === 'signed-out'
    && snap.runtime.status === 'disconnected'
    && snap.runtime.reason === 'signed-out'
  );
}

export function resolveShellState(
  shell: NimiShellElement | null,
  prevRevokedLatch = false,
): ShellScopeState {
  if (!shell) return prevRevokedLatch ? REVOKED_SHELL_STATE : EMPTY_SHELL_STATE;
  const snap = shell.snapshot;
  if (!snap) {
    if (prevRevokedLatch) return REVOKED_SHELL_STATE;
    const scope = shell.scope ?? null;
    return {
      scope,
      viewKey: scope?.viewKey ?? null,
      connected: Boolean(scope),
      revokedLatch: false,
    };
  }
  if (isSnapshotExplicitSignedOut(shell)) {
    return EMPTY_SHELL_STATE;
  }
  if (isSnapshotRevoked(shell)) {
    return REVOKED_SHELL_STATE;
  }
  if (snap.identity.status !== 'signed-in') {
    return prevRevokedLatch ? REVOKED_SHELL_STATE : EMPTY_SHELL_STATE;
  }
  if (snap.runtime.status === 'connected') {
    const scope = shell.scope ?? snap.runtime.scope;
    if (scope) {
      return {
        scope,
        viewKey: snap.webView?.viewKey ?? scope.viewKey,
        connected: true,
        revokedLatch: false,
      };
    }
  }
  if (prevRevokedLatch) {
    return REVOKED_SHELL_STATE;
  }
  if (
    snap.runtime.status === 'disconnected'
    && (snap.runtime.reason === 'manual-disconnect' || snap.runtime.reason === 'signed-out')
  ) {
    return EMPTY_SHELL_STATE;
  }
  if (snap.webView !== null) {
    return {
      scope: snap.webView.scope ?? null,
      viewKey: snap.webView.viewKey,
      connected: false,
      revokedLatch: false,
    };
  }
  return EMPTY_SHELL_STATE;
}

export function reduceShellScopeChange(
  prev: ShellScopeState,
  detail: NimiShellEvents['nimi:scope-change']['detail'],
  shell: NimiShellElement | null,
): ShellScopeState {
  switch (detail.reason) {
    case 'revoked':
      return REVOKED_SHELL_STATE;
    case 'signed-out':
      return EMPTY_SHELL_STATE;
    case 'manual-disconnect':
      return EMPTY_SHELL_STATE;
    case 'transient-disconnect':
      if (!detail.retained || !detail.viewKey || prev.revokedLatch || isSnapshotRevoked(shell)) {
        return prev.revokedLatch || isSnapshotRevoked(shell) ? REVOKED_SHELL_STATE : EMPTY_SHELL_STATE;
      }
      return {
        scope: null,
        viewKey: detail.viewKey,
        connected: false,
        revokedLatch: false,
      };
    case 'session-changed':
      if (!detail.retained || !detail.viewKey || prev.revokedLatch || isSnapshotRevoked(shell)) {
        return prev.revokedLatch || isSnapshotRevoked(shell) ? REVOKED_SHELL_STATE : EMPTY_SHELL_STATE;
      }
      return {
        scope: detail.scope,
        viewKey: detail.viewKey,
        connected: Boolean(detail.scope),
        revokedLatch: false,
      };
    case 'connected': {
      if (isSnapshotRevoked(shell)) return REVOKED_SHELL_STATE;
      const scope = detail.scope ?? shell?.scope ?? null;
      if (!scope) {
        return resolveShellState(shell, prev.revokedLatch);
      }
      return {
        scope,
        viewKey: detail.viewKey ?? scope.viewKey,
        connected: true,
        revokedLatch: false,
      };
    }
  }
}

function useNimiShellScope(): ShellScopeState {
  const [state, setState] = useState<ShellScopeState>(() => resolveShellState(getNimiShell()));

  useEffect(() => {
    const controller = new AbortController();
    let activeShell: NimiShellElement | null = null;
    const sync = () => {
      if (!activeShell) return;
      setState((prev) => {
        const next = resolveShellState(activeShell, prev.revokedLatch);
        return sameShellState(prev, next) ? prev : next;
      });
    };
    const onScopeChange = (event: NimiShellEvents['nimi:scope-change']) => {
      if (!activeShell) return;
      const detail = event.detail;
      setState((prev) => {
        const next = detail && typeof detail.reason === 'string'
          ? reduceShellScopeChange(prev, detail, activeShell)
          : resolveShellState(activeShell, prev.revokedLatch);
        return sameShellState(prev, next) ? prev : next;
      });
    };
    const onRevoked = () => {
      setState((prev) => (sameShellState(prev, REVOKED_SHELL_STATE) ? prev : REVOKED_SHELL_STATE));
    };

    void waitForNimiShell({ signal: controller.signal, timeoutMs: 0 })
      .then((shell) => {
        if (controller.signal.aborted) return;
        activeShell = shell;
        sync();
        shell.addEventListener('nimi:ready', sync);
        shell.addEventListener('nimi:scope-change', onScopeChange);
        shell.addEventListener('nimi:state-change', sync);
        shell.addEventListener('nimi:revoked', onRevoked);
      })
      .catch(() => {
        // Aborted on unmount.
      });

    return () => {
      controller.abort();
      activeShell?.removeEventListener('nimi:ready', sync);
      activeShell?.removeEventListener('nimi:scope-change', onScopeChange);
      activeShell?.removeEventListener('nimi:state-change', sync);
      activeShell?.removeEventListener('nimi:revoked', onRevoked);
    };
  }, []);

  return state;
}

export function App() {
  const { t } = useTranslation();
  const { scope, viewKey, connected } = useNimiShellScope();
  const retainedRef = useRef<{ viewKey: string; scope: StudioScope } | null>(null);
  const lastViewKeyRef = useRef<string | null>(null);
  if (lastViewKeyRef.current !== viewKey) {
    if (lastViewKeyRef.current !== null && typeof history !== 'undefined' && typeof location !== 'undefined') {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    lastViewKeyRef.current = viewKey;
  }
  if (viewKey && scope) {
    retainedRef.current = { viewKey, scope };
  } else if (!viewKey || retainedRef.current?.viewKey !== viewKey) {
    retainedRef.current = null;
  }
  const initialScope = viewKey && retainedRef.current?.viewKey === viewKey
    ? retainedRef.current.scope
    : null;
  return (
    <ShellErrorBoundary
      appName={t('app.name')}
      fallbackTitle={t('app.rendererFailedTitle')}
      fallbackHint={t('app.rendererFailedHint')}
    >
      {viewKey && initialScope ? (
        <ConnectedStudio
          key={viewKey}
          viewKey={viewKey}
          initialScope={initialScope}
          liveScope={scope}
          connected={connected}
        />
      ) : (
        <div className="ras-entry-fallback">
          <LoadingSkeleton lines={2} aria-label={t('entry.loadingAria')} />
        </div>
      )}
    </ShellErrorBoundary>
  );
}

function ConnectedStudio({
  viewKey,
  initialScope,
  liveScope,
  connected,
}: {
  viewKey: string;
  initialScope: StudioScope;
  liveScope: StudioScope | null;
  connected: boolean;
}) {
  const liveScopeRef = useRef<StudioScope | null>(liveScope);
  liveScopeRef.current = liveScope;
  const fallbackScopeRef = useRef<StudioScope>(initialScope);
  if (liveScope) fallbackScopeRef.current = liveScope;
  const connectionKeyRef = useRef(0);
  const lastConnectedScopeRef = useRef<StudioScope | null>(liveScope);
  if (liveScope && liveScope !== lastConnectedScopeRef.current) {
    connectionKeyRef.current += 1;
    lastConnectedScopeRef.current = liveScope;
  }
  const [sessionScope] = useState<StudioScope>(() => ({
    get client() {
      return (liveScopeRef.current ?? fallbackScopeRef.current).client;
    },
    get features() {
      return (liveScopeRef.current ?? fallbackScopeRef.current).features;
    },
    get signal() {
      return liveScopeRef.current ? liveScopeRef.current.signal : DISCONNECTED_SIGNAL;
    },
    viewKey,
  }));
  const [queryClient] = useState(createStudioQueryClient);
  const [router] = useState(() => createHashRouter([{ path: '*', element: <><WorldActivityBridge /><ShellLayout><AppRoutes /></ShellLayout></> }]));
  const previousLiveScopeRef = useRef<StudioScope | null>(liveScope);
  useEffect(() => {
    const previous = previousLiveScopeRef.current;
    previousLiveScopeRef.current = liveScope;
    if (liveScope && previous !== liveScope) {
      resumeWorldDraftAutosave(sessionScope);
      resumeCharacterDraftAutosave(sessionScope);
    }
  }, [liveScope, sessionScope]);
  useEffect(() => () => {
    endWorldDraftSession(sessionScope);
    endCharacterDraftSession(sessionScope);
    void queryClient.cancelQueries();
    queryClient.clear();
    router.dispose();
    history.replaceState(history.state, '', location.pathname + location.search);
  }, [sessionScope, queryClient, router]);
  return (
    <StudioScopeProvider
      scope={sessionScope}
      connected={connected}
      connectionKey={connectionKeyRef.current}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
          <NimiToaster />
        </TooltipProvider>
      </QueryClientProvider>
    </StudioScopeProvider>
  );
}
