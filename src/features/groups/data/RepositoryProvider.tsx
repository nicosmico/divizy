import { useMemo, useState, type ReactNode } from 'react';

import {
  InMemorySnapshotRepository,
  InMemoryViewerRepository,
  type GroupRepository,
  type SnapshotRepository,
  type ViewerRepository,
} from '@/data';
import { InMemorySharedGroupRefRepository } from '@/data/shared/in-memory-shared-group-ref-repository';
import {
  SharedGroupError,
  type SharedGroupGateway,
} from '@/data/shared/shared-group-gateway';
import type { SharedGroupRefRepository } from '@/data/shared/shared-group-ref-repository';
import { newId as defaultNewId } from '@/lib/id';
import { ServicesContext } from './services';
import { SharedGroupStore } from './shared-store';

interface RepositoryProviderProps {
  repository: GroupRepository;
  /** Saved read-only snapshots. Defaults to an empty in-memory repository. */
  snapshotRepository?: SnapshotRepository;
  /** Who "you" are on this device. Defaults to an empty in-memory repository. */
  viewerRepository?: ViewerRepository;
  /** Shared group references. Defaults to an empty in-memory repository. */
  sharedRefRepository?: SharedGroupRefRepository;
  /** Loads the remote gateway. Without it Shared groups are unavailable (tests pass an in-memory one). */
  sharedGateway?: () => Promise<SharedGroupGateway>;
  now?: () => string;
  newId?: () => string;
  children: ReactNode;
}

/**
 * Injects the `GroupRepository` (and the clock and id generator) through
 * context: `LocalStorageGroupRepository` in production,
 * `InMemoryGroupRepository` in tests.
 */
export function RepositoryProvider({
  repository,
  snapshotRepository,
  viewerRepository,
  sharedRefRepository,
  sharedGateway,
  now = () => new Date().toISOString(),
  newId = defaultNewId,
  children,
}: RepositoryProviderProps) {
  const [fallbackSnapshots] = useState(() => new InMemorySnapshotRepository());
  const [fallbackViewers] = useState(() => new InMemoryViewerRepository());
  const [fallbackRefs] = useState(() => new InMemorySharedGroupRefRepository());
  const [fallbackGateway] = useState(
    () => () =>
      Promise.reject<SharedGroupGateway>(
        new SharedGroupError('unavailable', 'No shared gateway configured')
      )
  );
  const snapshots = snapshotRepository ?? fallbackSnapshots;
  const viewers = viewerRepository ?? fallbackViewers;
  const sharedRefs = sharedRefRepository ?? fallbackRefs;
  const gateway = sharedGateway ?? fallbackGateway;
  const [sharedStore] = useState(() => new SharedGroupStore(gateway));
  const value = useMemo(
    () => ({
      repository,
      snapshots,
      viewers,
      sharedRefs,
      sharedGateway: gateway,
      sharedStore,
      now,
      newId,
    }),
    [
      repository,
      snapshots,
      viewers,
      sharedRefs,
      gateway,
      sharedStore,
      now,
      newId,
    ]
  );
  return (
    <ServicesContext.Provider value={value}>
      {children}
    </ServicesContext.Provider>
  );
}
