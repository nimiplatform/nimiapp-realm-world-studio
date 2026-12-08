import { createContext, useContext, type ReactNode } from 'react';
import type { NimiAppScope } from '@nimiplatform/app-shell';

export type StudioScope = NimiAppScope;
const Context = createContext<StudioScope | null>(null);
const ConnectedContext = createContext<boolean>(true);

export function StudioScopeProvider({
  scope,
  connected = true,
  children,
}: {
  scope: StudioScope;
  connected?: boolean;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={scope}>
      <ConnectedContext.Provider value={connected}>{children}</ConnectedContext.Provider>
    </Context.Provider>
  );
}

export function useStudioScope(): StudioScope {
  const scope = useContext(Context);
  if (!scope) throw new Error('StudioScopeProvider is required.');
  return scope;
}

export function useStudioConnected(): boolean {
  return useContext(ConnectedContext);
}
