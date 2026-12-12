import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { copySnapshotAsGroup, createSnapshot, type Group } from '@/domain';
import { groupKeys, useServices } from '@/features/groups/data';
import { track } from '@/lib/analytics';

const COPY_FAILED =
  'No pudimos crear la copia. Revisa el espacio de tu dispositivo e inténtalo de nuevo.';

/**
 * `copy(group)` makes an editable copy of a group (through a capture,
 * `createSnapshot`) as a new group of your own (ADR 0013) and resolves with
 * it, or with `null` after an error toast. It carries over who you said you
 * were in that group (ADR 0007) to the member of the copy.
 */
export function useCopySnapshot() {
  const { repository, viewers, now, newId } = useServices();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (source: Group): Promise<Group | null> => {
      const snapshot = createSnapshot(source, now());
      const result = copySnapshotAsGroup(snapshot, { newId, now: now() });
      if (!result.ok) {
        toast.error(result.error.message);
        return null;
      }
      const { group, memberIdMap } = result.value;
      try {
        await repository.save(group);
      } catch {
        toast.error(COPY_FAILED);
        return null;
      }
      // Best effort: failing to remember who you are only means being asked again.
      try {
        const choice = await viewers.get({ kind: 'group', id: source.id });
        // The capture names members by position (m0, m1…).
        const index =
          choice && 'memberId' in choice
            ? source.members.findIndex((m) => m.id === choice.memberId)
            : -1;
        const captured = snapshot.members[index]?.id;
        const memberId = captured ? memberIdMap.get(captured) : undefined;
        if (choice && 'none' in choice) {
          await viewers.set({ kind: 'group', id: group.id }, choice);
        } else if (memberId) {
          await viewers.set({ kind: 'group', id: group.id }, { memberId });
        }
      } catch {
        // ignored on purpose
      }
      await queryClient.invalidateQueries({ queryKey: groupKeys.all });
      track('snapshot_copied');
      return group;
    },
  });

  return {
    copy: (group: Group) => mutation.mutateAsync(group),
    isPending: mutation.isPending,
  };
}
