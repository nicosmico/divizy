import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

import {
  CHANGES_PAGE_SIZE,
  type SharedChange,
  type SharedGroupLinks,
  type SharedGroupRef,
  type SharedRole,
  type NewSharedChange,
} from '@/data/shared';
import {
  historyBeforeSharing,
  linksRotatedChange,
  type Group,
  type GroupId,
} from '@/domain';
import { track } from '@/lib/analytics';
import { groupKeys } from './query-keys';
import { useServices } from './services';
import {
  EMPTY_SHARED_STATE,
  type SharedGroupState,
  type SharedGroupStore,
} from './shared-store';

export const sharedKeys = {
  all: ['shared'] as const,
  refs: () => [...sharedKeys.all, 'refs'] as const,
  links: (groupId: GroupId) => [...sharedKeys.all, 'links', groupId] as const,
  changes: (groupId: GroupId) =>
    [...sharedKeys.all, 'changes', groupId] as const,
};

/** The Shared groups this phone entered, oldest first. */
export function useSharedRefs() {
  const { sharedRefs } = useServices();
  return useQuery({
    queryKey: sharedKeys.refs(),
    queryFn: () => sharedRefs.list(),
  });
}

/** The reference of one group, `null` when it is a local group (or unknown). */
export function useSharedRef(groupId: GroupId): {
  ref: SharedGroupRef | null | undefined;
  isPending: boolean;
} {
  const { data, isPending } = useSharedRefs();
  return {
    ref: data ? (data.find((r) => r.groupId === groupId) ?? null) : undefined,
    isPending,
  };
}

const NONE = EMPTY_SHARED_STATE;

/** Live data of a Shared group (nothing while `groupId` is `null`). */
export function useSharedGroupState(groupId: GroupId | null): SharedGroupState {
  const { sharedStore } = useServices();
  const subscribe = useCallback(
    (listener: () => void) =>
      groupId ? sharedStore.watch(groupId, listener) : () => undefined,
    [sharedStore, groupId]
  );
  return useSyncExternalStore(subscribe, () =>
    groupId ? sharedStore.getState(groupId) : NONE
  );
}

function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

/** `navigator.onLine`, live. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );
}

/** Whether a Shared group can be written to right now (spec, "Sin conexión"). */
export type SharedConnection = 'online' | 'offline' | 'quota';

export function sharedConnection(
  state: SharedGroupState,
  online: boolean
): SharedConnection {
  if (state.outage === 'quota') return 'quota';
  if (!online || state.outage) return 'offline';
  return 'online';
}

/** The codes of both links of a group this phone edits. */
export function useSharedLinks(groupId: GroupId, enabled = true) {
  const { sharedGateway } = useServices();
  return useQuery<SharedGroupLinks>({
    queryKey: sharedKeys.links(groupId),
    queryFn: async () => (await sharedGateway()).getLinks(groupId),
    enabled,
    retry: false,
  });
}

/** `https://divizy.web.app/g/<code>` */
export function sharedLinkUrl(code: string): string {
  return `${window.location.origin}/g/${code}`;
}

/** «Invitar a editar» failed: nothing changed locally. */
export const CONVERT_FAILED_MESSAGE =
  'No pudimos subir el grupo. Revisa tu conexión e inténtalo de nuevo. Tu grupo no cambió.';

/** How long the converted group stays followed until its screen takes over. */
const HANDOVER_MS = 2000;
/** Gives up waiting for the first snapshot (the screen then shows loading). */
const FIRST_SNAPSHOT_TIMEOUT_MS = 5000;

function firstSnapshot(store: SharedGroupStore, groupId: GroupId) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      stop();
      resolve();
    };
    const timer = setTimeout(done, FIRST_SNAPSHOT_TIMEOUT_MS);
    const stop = store.watch(groupId, () => {
      const state = store.getState(groupId);
      if (state.snapshot || state.error) done();
    });
    const state = store.getState(groupId);
    if (state.snapshot || state.error) done();
  });
}

/**
 * «Invitar a editar»: uploads a local group as a Shared group with the same id
 * and turns it into a reference. If anything before the reference is saved
 * fails, the group stays local and unchanged. The Viewer choice is kept (same
 * id). Resolves the links, or `null` after a failure.
 */
export function useConvertToShared() {
  const { repository, sharedRefs, sharedGateway, sharedStore, viewers, now } =
    useServices();
  const queryClient = useQueryClient();

  /** What was done while it was local, on behalf of this phone's Viewer. */
  async function historyOf(group: Group): Promise<NewSharedChange[]> {
    const choice = await viewers
      .get({ kind: 'group', id: group.id })
      .catch(() => null);
    const viewerMemberId =
      choice && 'memberId' in choice ? choice.memberId : null;
    return historyBeforeSharing(group, now()).map((c) => ({
      ...c,
      viewerMemberId,
    }));
  }

  const mutation = useMutation({
    mutationFn: async (groupId: GroupId): Promise<SharedGroupLinks | null> => {
      try {
        const group = await repository.get(groupId);
        if (!group) return null;
        const gateway = await sharedGateway();
        const { ref, links } = await gateway.create(
          group,
          await historyOf(group)
        );
        await sharedRefs.set(ref);
        queryClient.setQueryData(sharedKeys.links(groupId), links);
        // Start following it before the local copy goes, so the screen
        // switches from one to the other without a loading state.
        const release = sharedStore.watch(groupId, () => undefined);
        await firstSnapshot(sharedStore, groupId);
        setTimeout(release, HANDOVER_MS);
        await repository.delete(groupId).catch(() => undefined);
        await queryClient.invalidateQueries({ queryKey: sharedKeys.refs() });
        await queryClient.invalidateQueries({ queryKey: groupKeys.all });
        track('shared_group_created');
        return links;
      } catch {
        return null;
      }
    },
  });

  return {
    convert: (groupId: GroupId) => mutation.mutateAsync(groupId),
    isPending: mutation.isPending,
  };
}

/** The History of changes, `CHANGES_PAGE_SIZE` at a time, newest first. */
export function useSharedChanges(groupId: GroupId, enabled = true) {
  const { sharedGateway } = useServices();
  return useInfiniteQuery({
    queryKey: sharedKeys.changes(groupId),
    queryFn: async ({ pageParam }) =>
      (await sharedGateway()).listChanges(groupId, {
        limit: CHANGES_PAGE_SIZE,
        before: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: SharedChange[]) =>
      last.length < CHANGES_PAGE_SIZE ? undefined : last[last.length - 1]!.at,
    enabled,
    retry: false,
  });
}

const NEEDS_CONNECTION = 'Necesitas conexión para hacer esto.';

/**
 * «Cambiar link para editar / para ver»: the old code stops letting anyone
 * in; whoever is already in stays. Recorded in the History of changes.
 * Resolves `false` after an error toast.
 */
export function useRotateLink(groupId: GroupId) {
  const { sharedGateway, viewers, now } = useServices();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (role: SharedRole): Promise<boolean> => {
      try {
        const choice = await viewers
          .get({ kind: 'group', id: groupId })
          .catch(() => null);
        const links = await (
          await sharedGateway()
        ).rotateLink(groupId, role, {
          at: now(),
          viewerMemberId:
            choice && 'memberId' in choice ? choice.memberId : null,
          ...linksRotatedChange(role),
        });
        queryClient.setQueryData(sharedKeys.links(groupId), links);
        void queryClient.invalidateQueries({
          queryKey: sharedKeys.changes(groupId),
        });
        track('shared_link_rotated', { role });
        return true;
      } catch {
        toast.error(NEEDS_CONNECTION);
        return false;
      }
    },
  });
  return {
    rotate: (role: SharedRole) => mutation.mutateAsync(role),
    isPending: mutation.isPending,
  };
}

/**
 * «Salir del grupo» (Leave group): deletes this phone's member doc and its
 * reference. The group stays as it is for everyone else. Resolves `false`
 * after an error toast.
 */
export function useLeaveShared(groupId: GroupId) {
  const { sharedGateway, sharedRefs } = useServices();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (onLeft: () => void): Promise<boolean> => {
      try {
        await (await sharedGateway()).leave(groupId);
      } catch {
        toast.error(NEEDS_CONNECTION);
        return false;
      }
      track('shared_group_left');
      // Off the group's screen before its reference goes (no "not found").
      onLeft();
      await sharedRefs.remove(groupId).catch(() => undefined);
      queryClient.removeQueries({ queryKey: sharedKeys.links(groupId) });
      queryClient.removeQueries({ queryKey: sharedKeys.changes(groupId) });
      await queryClient.invalidateQueries({ queryKey: sharedKeys.refs() });
      return true;
    },
  });
  return {
    /** `onLeft` runs once the server let go, before the reference is removed. */
    leave: (onLeft: () => void) => mutation.mutateAsync(onLeft),
    isPending: mutation.isPending,
  };
}

/** Forgets the reference of a Shared group that no longer exists. */
export function useForgetSharedRef() {
  const { sharedRefs } = useServices();
  const queryClient = useQueryClient();
  return async (groupId: GroupId) => {
    await sharedRefs.remove(groupId).catch(() => undefined);
    await queryClient.invalidateQueries({ queryKey: sharedKeys.refs() });
  };
}
