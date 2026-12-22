import { useEffect, useRef, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  getNimiShell,
  waitForNimiShell,
  type NimiShellElement,
  type NimiAppView,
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

const DISCONNECTED_SIGNAL = (() => {
  const controller = new AbortController();
  controller.abort(new DOMException('Reconnecting to Nimi Runtime', 'AbortError'));
  return controller.signal;
})();

function readView(shell: NimiShellElement | null) {
  const snapshot = shell?.ready ? shell.snapshot : null;
  return snapshot && !snapshot.revoked ? snapshot.view : null;
}

function useNimiShellView() {
  const [view, setView] = useState<NimiAppView | null>(() => readView(getNimiShell()));
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void waitForNimiShell({ signal, timeoutMs: 0 }).then((shell) => {
      if (signal.aborted) return;
      const sync = () => setView(readView(shell));
      shell.addEventListener('nimi:state-change', sync, { signal });
      sync();
    }, () => undefined);
    return () => controller.abort();
  }, []);
  return view;
}

export function App() {
  const { t } = useTranslation();
  const view = useNimiShellView();
  const scope = view?.scope ?? null;
  const viewKey = view?.viewKey ?? null;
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
          connected={Boolean(scope)}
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
