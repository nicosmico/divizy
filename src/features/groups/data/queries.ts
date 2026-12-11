import { useQuery } from '@tanstack/react-query';

import type { SharedGroupRef } from '@/data/shared';
import type { Group, GroupId } from '@/domain';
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
  /** Set when it is a Shared group (ADR 0015): its reference and live state. */
  shared: { ref: SharedGroupRef; state: SharedGroupState } | null;
}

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

  if (local.isPending || refPending) {
    return { data: undefined, isPending: true, shared: null };
  }
  if (local.data) return { data: local.data, isPending: false, shared: null };
  if (!ref) return { data: null, isPending: false, shared: null };
  if (state.snapshot) {
    return {
      data: state.snapshot.group,
      isPending: false,
      shared: { ref, state },
    };
  }
  if (state.error) {
    return { data: null, isPending: false, shared: { ref, state } };
  }
  return { data: undefined, isPending: true, shared: { ref, state } };
}
