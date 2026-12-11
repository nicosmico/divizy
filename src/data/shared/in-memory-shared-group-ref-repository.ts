import type { GroupId } from '@/domain';
import type { SharedGroupRef } from './shared-group-gateway';
import type { SharedGroupRefRepository } from './shared-group-ref-repository';

/** Repository backed by a Map. For tests and as a reference implementation. */
export class InMemorySharedGroupRefRepository implements SharedGroupRefRepository {
  private readonly refs = new Map<GroupId, SharedGroupRef>();

  constructor(initial: readonly SharedGroupRef[] = []) {
    for (const ref of initial) this.refs.set(ref.groupId, { ...ref });
  }

  async list(): Promise<SharedGroupRef[]> {
    return [...this.refs.values()].map((ref) => ({ ...ref }));
  }

  async get(groupId: GroupId): Promise<SharedGroupRef | null> {
    const ref = this.refs.get(groupId);
    return ref ? { ...ref } : null;
  }

  async set(ref: SharedGroupRef): Promise<void> {
    this.refs.set(ref.groupId, { ...ref });
  }

  async remove(groupId: GroupId): Promise<void> {
    this.refs.delete(groupId);
  }
}
