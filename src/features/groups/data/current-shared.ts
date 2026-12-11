import { createContext, useContext } from 'react';

import type { SharedGroupRef } from '@/data/shared';

/** The reference of the Shared group on screen; `null` in a local group. */
export const CurrentSharedContext = createContext<SharedGroupRef | null>(null);

/** Inside `GroupLayout`: the Shared group's reference, or `null` when local. */
export function useCurrentShared(): SharedGroupRef | null {
  return useContext(CurrentSharedContext);
}
