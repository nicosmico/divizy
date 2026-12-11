import { z } from 'zod';

import type { GroupId } from '@/domain';
import type { SharedGroupRef } from './shared-group-gateway';
import type { SharedGroupRefRepository } from './shared-group-ref-repository';

export const SHARED_REFS_STORAGE_KEY = 'divizy.shared';

const refSchema = z.strictObject({
  groupId: z.string().min(1),
  code: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
  role: z.enum(['edit', 'view']),
});

/** `{ version: 1, refs: [ref, ...] }`, oldest first. */
const documentSchema = z.object({
  version: z.literal(1),
  refs: z.array(z.unknown()),
});

export interface LocalStorageSharedGroupRefRepositoryOptions {
  storage?: Storage;
}

/**
 * Keeps the references in their own `localStorage` key (`divizy.shared`). A
 * reference that does not parse is skipped rather than failing the list: the
 * group is still in the cloud and its link brings it back.
 */
export class LocalStorageSharedGroupRefRepository implements SharedGroupRefRepository {
  private readonly storage: Storage;

  constructor(options: LocalStorageSharedGroupRefRepositoryOptions = {}) {
    this.storage = options.storage ?? window.localStorage;
  }

  async list(): Promise<SharedGroupRef[]> {
    return this.read();
  }

  async get(groupId: GroupId): Promise<SharedGroupRef | null> {
    return this.read().find((ref) => ref.groupId === groupId) ?? null;
  }

  async set(ref: SharedGroupRef): Promise<void> {
    const refs = this.read();
    const index = refs.findIndex((r) => r.groupId === ref.groupId);
    if (index === -1) refs.push({ ...ref });
    else refs[index] = { ...ref };
    this.write(refs);
  }

  async remove(groupId: GroupId): Promise<void> {
    const refs = this.read();
    const kept = refs.filter((ref) => ref.groupId !== groupId);
    if (kept.length !== refs.length) this.write(kept);
  }

  private read(): SharedGroupRef[] {
    let raw: unknown;
    try {
      const text = this.storage.getItem(SHARED_REFS_STORAGE_KEY);
      if (text === null) return [];
      raw = JSON.parse(text);
    } catch {
      return [];
    }
    const parsed = documentSchema.safeParse(raw);
    if (!parsed.success) return [];
    const refs: SharedGroupRef[] = [];
    for (const value of parsed.data.refs) {
      const ref = refSchema.safeParse(value);
      if (ref.success) refs.push(ref.data);
    }
    return refs;
  }

  private write(refs: SharedGroupRef[]): void {
    this.storage.setItem(
      SHARED_REFS_STORAGE_KEY,
      JSON.stringify({ version: 1, refs })
    );
  }
}
