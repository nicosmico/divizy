import type { GroupId } from '@/domain';
import type { SharedGroupRef } from './shared-group-gateway';

/**
 * The Shared groups this phone entered (ADR 0015): only how to reach each one
 * (`{ groupId, code, role }`), never its data, which lives remotely. Kept
 * apart from the local groups so Mis grupos can list both.
 */
export interface SharedGroupRefRepository {
  /** All references, oldest first. */
  list(): Promise<SharedGroupRef[]>;
  get(groupId: GroupId): Promise<SharedGroupRef | null>;
  /** Saves the reference or replaces the one of the same group. */
  set(ref: SharedGroupRef): Promise<void>;
  /** Forgets the group on this phone (Leave group). Unknown ids are a no-op. */
  remove(groupId: GroupId): Promise<void>;
}
