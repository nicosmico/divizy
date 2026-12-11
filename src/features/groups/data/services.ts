import { createContext, useContext } from 'react';

import type {
  GroupRepository,
  SnapshotRepository,
  ViewerRepository,
} from '@/data';
import type {
  SharedGroupGateway,
  SharedGroupRefRepository,
} from '@/data/shared';
import type { SharedGroupStore } from './shared-store';

export interface Services {
  repository: GroupRepository;
  /** Snapshots saved from a read-only link (ADR 0006). */
  snapshots: SnapshotRepository;
  /** Who "you" are on this device, per group and per snapshot (ADR 0007). */
  viewers: ViewerRepository;
  /** The Shared groups this phone entered (ADR 0015). */
  sharedRefs: SharedGroupRefRepository;
  /** The remote gateway, loaded on first use (Firebase is its own chunk). */
  sharedGateway: () => Promise<SharedGroupGateway>;
  /** Live data of the Shared groups on screen. */
  sharedStore: SharedGroupStore;
  /** Current time as an ISO timestamp. Injectable so tests are deterministic. */
  now: () => string;
  /** New unique id. Injectable for the same reason. */
  newId: () => string;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error('useServices must be used inside <RepositoryProvider>');
  }
  return services;
}
