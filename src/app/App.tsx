import { BrowserRouter } from 'react-router';

import {
  LocalStorageGroupRepository,
  LocalStorageSnapshotRepository,
  LocalStorageStore,
  LocalStorageViewerRepository,
} from '@/data';
// Direct imports: the in-memory gateway (tests) stays out of the bundle.
import { loadSharedGroupGateway } from '@/data/shared/load-shared-group-gateway';
import { LocalStorageSharedGroupRefRepository } from '@/data/shared/local-storage-shared-group-ref-repository';
import { PageviewTracker } from './PageviewTracker';
import { AppProviders } from './providers';
import { AppRoutes } from './router';

// One store: groups and snapshots live in the same document.
const store = new LocalStorageStore();
const repository = new LocalStorageGroupRepository({ store });
const snapshotRepository = new LocalStorageSnapshotRepository({ store });
// Who "you" are is a preference of the device: its own key, outside the store (ADR 0007).
const viewerRepository = new LocalStorageViewerRepository();
// Shared groups (ADR 0015): references on the device, data in Firestore.
const sharedRefRepository = new LocalStorageSharedGroupRefRepository();

export function App() {
  return (
    <AppProviders
      repository={repository}
      snapshotRepository={snapshotRepository}
      viewerRepository={viewerRepository}
      sharedRefRepository={sharedRefRepository}
      sharedGateway={loadSharedGroupGateway}
    >
      <BrowserRouter>
        <PageviewTracker />
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
