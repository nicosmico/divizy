import { createContext, useContext } from 'react';

import type { SharedGroupRef } from '@/data/shared';
import type { SharedConnection } from './shared';

/** The reference of the Shared group on screen; `null` in a local group. */
export const CurrentSharedContext = createContext<SharedGroupRef | null>(null);

/** Inside `GroupLayout`: the Shared group's reference, or `null` when local. */
export function useCurrentShared(): SharedGroupRef | null {
  return useContext(CurrentSharedContext);
}

export interface SharedLive {
  connection: SharedConnection;
  /** Ids of this phone's Pending expenses (and payments). */
  pending: ReadonlySet<string>;
}

/** Live status of the Shared group on screen; always online in a local group. */
export const SharedLiveContext = createContext<SharedLive>({
  connection: 'online',
  pending: new Set(),
});

export function useSharedLive(): SharedLive {
  return useContext(SharedLiveContext);
}

export const NEEDS_CONNECTION_MESSAGE = 'Necesitas conexión para editar';

/**
 * `true` in a Shared group without a connection: everything but adding an
 * expense is disabled and explains «Necesitas conexión para editar».
 */
export function useNeedsConnection(): boolean {
  return useSharedLive().connection !== 'online';
}
