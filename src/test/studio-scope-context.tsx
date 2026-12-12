import type { ReactNode } from 'react';
import { StudioScopeProvider, type StudioScope } from '../shell/renderer/app-shell/studio-scope.js';

// Explicit component/operation fixtures only. They provide no Runtime bridge,
// approval or inference result; tests supply the actual exercised operation doubles.
export function createStudioTestScope(client: unknown = {}): StudioScope {
  return {
    client: client as StudioScope['client'],
    features: { modelSettings: true, localAgents: false, agentManagement: false },
    signal: new AbortController().signal,
    viewKey: 'unit-scope',
  };
}

export const studioTestScope = createStudioTestScope();

export function StudioTestProviders({ children, scope = studioTestScope }: { children: ReactNode; scope?: StudioScope }) {
  return <StudioScopeProvider scope={scope}>{children}</StudioScopeProvider>;
}
