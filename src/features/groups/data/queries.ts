import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { SharedGroupRef } from '@/data/shared';
import {
  partitionValidEntities,
  salvageGroup,
  type Group,
  type GroupId,
  type InvalidEntity,
} from '@/domain';
import { groupKeys } from './query-keys';
import { useServices } from './services';
import { useSharedGroupState, useSharedRef } from './shared';
import type { SharedGroupState } from './shared-store';

/** All local groups, most recently updated first. */
export function useGroups() {
  const { repository } = useServices();
  return useQuery({
    queryKey: groupKeys.list(),
    queryFn: () => repository.list(),
  });
}

export interface UseGroupResult {
  /** The group, `null` when it does not exist, `undefined` while loading. */
  data: Group | null | undefined;
  isPending: boolean;
  /**
   * Set when it is a Shared group (ADR 0015): its reference, live state and
   * the expenses and payments set aside because they break the domain (they
   * are not in `data`).
   */
  shared: {
    ref: SharedGroupRef;
    state: SharedGroupState;
    invalid: InvalidEntity[];
    /**
     * The group's own name, currency or members are broken: `data` is what
     * could be salvaged (`salvageGroup`) and the group is shown read-only.
     */
    damaged: boolean;
  } | null;
}

const NO_INVALID: InvalidEntity[] = [];

/**
 * One group: local (from the repository) or shared (live from the gateway,
 * when this phone has its reference).
 */
export function useGroup(groupId: GroupId): UseGroupResult {
  const { repository } = useServices();
  const local = useQuery<Group | null>({
    queryKey: groupKeys.detail(groupId),
    queryFn: () => repository.get(groupId),
  });
  const { ref, isPending: refPending } = useSharedRef(groupId);
  const sharedId = local.data === null && ref ? ref.groupId : null;
  const state = useSharedGroupState(sharedId);
  const raw = state.snapshot?.group;
  // Only what passes the domain is counted (ADR 0015). A broken name,
  // currency or member list shows what could be salvaged.
  const partition = useMemo(() => {
    if (!raw) return null;
    const result = partitionValidEntities(raw);
    return result.ok
      ? { group: result.group, invalid: result.invalid, damaged: false }
      : { group: salvageGroup(raw), invalid: NO_INVALID, damaged: true };
  }, [raw]);

  if (local.isPending || refPending) {
    return { data: undefined, isPending: true, shared: null };
  }
  if (local.data) return { data: local.data, isPending: false, shared: null };
  if (!ref) return { data: null, isPending: false, shared: null };
  if (partition) {
    return {
      data: partition.group,
      isPending: false,
      shared: {
        ref,
        state,
        invalid: partition.invalid,
        damaged: partition.damaged,
      },
    };
  }
  const shared = { ref, state, invalid: NO_INVALID, damaged: false };
  if (state.error) return { data: null, isPending: false, shared };
  return { data: undefined, isPending: true, shared };
}
