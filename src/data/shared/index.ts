// Shared groups (ADR 0015). The Firestore gateway is NOT exported here: load
// it with `loadSharedGroupGateway()` so Firebase stays out of the initial JS.
export {
  CHANGES_PAGE_SIZE,
  LINK_CODE_LENGTH,
  SHARED_RETENTION_MS,
  SharedGroupError,
  type ChangesPage,
  type NewSharedChange,
  type OfflineEntity,
  type SharedChange,
  type SharedGroupErrorCode,
  type SharedGroupGateway,
  type SharedGroupLinks,
  type SharedGroupRef,
  type SharedGroupSnapshot,
  type SharedRole,
  type TransactOptions,
  type TransactResult,
} from './shared-group-gateway';
export {
  InMemorySharedBackend,
  InMemorySharedGroupGateway,
} from './in-memory-shared-group-gateway';
export type { SharedGroupRefRepository } from './shared-group-ref-repository';
export { InMemorySharedGroupRefRepository } from './in-memory-shared-group-ref-repository';
export {
  LocalStorageSharedGroupRefRepository,
  SHARED_REFS_STORAGE_KEY,
  type LocalStorageSharedGroupRefRepositoryOptions,
} from './local-storage-shared-group-ref-repository';
export { loadSharedGroupGateway } from './load-shared-group-gateway';
