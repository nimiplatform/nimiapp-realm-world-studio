import { createContext, useContext, type ReactNode } from 'react';
import type { NimiAppScope } from '@nimiplatform/app-shell';

export type StudioScope = NimiAppScope;
const Context = createContext<StudioScope | null>(null);
const ConnectedContext = createContext<boolean>(true);
const ConnectionKeyContext = createContext<number>(0);

export function StudioScopeProvider({
  scope,
  connected = true,
  connectionKey = 0,
  children,
}: {
  scope: StudioScope;
  connected?: boolean;
  connectionKey?: number;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={scope}>
      <ConnectedContext.Provider value={connected}>
        <ConnectionKeyContext.Provider value={connectionKey}>{children}</ConnectionKeyContext.Provider>
      </ConnectedContext.Provider>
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

export function useStudioConnectionKey(): number {
  return useContext(ConnectionKeyContext);
}
