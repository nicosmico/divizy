import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
  createGroup,
  describeChange,
  touch,
  type CurrencyCode,
  type DomainError,
  type Group,
  type GroupId,
  type NewMemberInput,
  type Result,
} from '@/domain';
import {
  SharedGroupError,
  type NewSharedChange,
  type OfflineEntity,
} from '@/data/shared/shared-group-gateway';
import { track } from '@/lib/analytics';
import { groupKeys, viewerKeys } from './query-keys';
import { useServices } from './services';

/** Failures that are not the user's fault. The hook already showed a toast. */
export interface InfrastructureError {
  code:
    'save_failed' | 'group_not_found' | 'offline' | 'forbidden' | 'conflict';
  message: string;
}

export type OperationError = DomainError | InfrastructureError;

/** A successful operation, with what is needed to take it back. */
export interface OperationSuccess {
  ok: true;
  /** The group as saved. */
  value: Group;
  /** The group as it was before the operation. */
  previous: Group;
  /**
   * Restores `previous`, but only if the group was not changed since this
   * operation (same `updatedAt`). Otherwise it shows "No se pudo deshacer
   * porque el grupo cambió." and resolves `false`. Shows its own toast.
   */
  undo: () => Promise<boolean>;
}

export type OperationResult =
  OperationSuccess | { ok: false; error: OperationError };

/** How long the "Deshacer" toast stays on screen. */
export const UNDO_DURATION_MS = 6000;

export const UNDO_FAILED_MESSAGE =
  'No se pudo deshacer porque el grupo cambió. Revisa los cambios y corrígelos a mano.';

const SAVE_FAILED: InfrastructureError = {
  code: 'save_failed',
  message:
    'No pudimos guardar los cambios. Revisa el espacio de tu dispositivo e inténtalo de nuevo.',
};

/**
 * Success toast with a "Deshacer" button that calls `result.undo()`. Use it
 * after removing something that has no confirmation step.
 */
export function toastUndoable(message: string, result: OperationSuccess) {
  toast.success(message, {
    duration: UNDO_DURATION_MS,
    action: { label: 'Deshacer', onClick: () => void result.undo() },
  });
}

export function isInfrastructureError(
  error: OperationError
): error is InfrastructureError {
  return (
    error.code === 'save_failed' ||
    error.code === 'group_not_found' ||
    error.code === 'offline' ||
    error.code === 'forbidden' ||
    error.code === 'conflict'
  );
}

const GROUP_NOT_FOUND: InfrastructureError = {
  code: 'group_not_found',
  message: 'Este grupo ya no existe. Vuelve a Mis grupos.',
};

/** What a failed write to a Shared group means for the person. */
function sharedFailure(error: unknown): InfrastructureError {
  if (error instanceof SharedGroupError) {
    if (error.code === 'not-found') return GROUP_NOT_FOUND;
    if (error.code === 'permission-denied') {
      return {
        code: 'forbidden',
        message: 'No tienes permiso para editar este grupo.',
      };
    }
  }
  return OFFLINE;
}

const OFFLINE: InfrastructureError = {
  code: 'offline',
  message: 'Necesitas conexión para editar.',
};

function isOutage(error: unknown): boolean {
  return (
    !(error instanceof SharedGroupError) ||
    error.code === 'unavailable' ||
    error.code === 'resource-exhausted'
  );
}

/** The one expense or payment that `next` adds to `prev`, if that is all it does. */
function addedEntity(prev: Group, next: Group): OfflineEntity | null {
  const expenses = new Set(prev.expenses.map((e) => e.id));
  const payments = new Set(prev.payments.map((p) => p.id));
  const newExpenses = next.expenses.filter((e) => !expenses.has(e.id));
  const newPayments = next.payments.filter((p) => !payments.has(p.id));
  if (newExpenses.length + newPayments.length !== 1) return null;
  return newExpenses[0]
    ? { kind: 'expense', expense: newExpenses[0] }
    : { kind: 'payment', payment: newPayments[0]! };
}

/**
 * `guard` refused the latest version: someone else changed it first. No toast:
 * the form says it (spec, "Concurrencia").
 */
/** How long adding waits for the server before it goes as a Pending expense. */
export const ADD_WAIT_MS = 4000;

/** Rejects with `unavailable` when `promise` takes longer than `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SharedGroupError('unavailable', 'No answer')),
      ms
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export const CONFLICT: InfrastructureError = {
  code: 'conflict',
  message:
    'Alguien cambió este gasto mientras lo editabas y tu edición no se guardó. Ya ves su versión: vuelve a hacer tus cambios.',
};

export interface RunOptions {
  /**
   * Checked in a Shared group against the latest version, inside the
   * transaction; `false` writes nothing and resolves with `CONFLICT`. Used
   * with the `revision` an expense had when its form opened.
   */
  guard?: (current: Group) => boolean;
  /**
   * The operation only adds one expense or payment: in a Shared group without
   * a connection it is written with `addOffline` and shows as a Pending
   * expense instead of failing (spec, "Sin conexión").
   */
  offlineAdd?: boolean;
}

/**
 * Domain function applied to the current group, e.g.
 * `(group) => renameMember(group, id, name)`.
 */
export type GroupOperation = (group: Group) => Result<Group>;

/**
 * Applies a domain operation to a group and saves it.
 *
 * `run(operation)` always resolves (never rejects):
 * - domain failure: `{ ok: false, error }` with the `DomainError`, nothing is
 *   saved; the caller shows `error.message` inline.
 * - save failure (e.g. storage quota): shows an error toast and resolves with
 *   `code: 'save_failed'` (use `isInfrastructureError` to skip inline display).
 * - success: `touch(group, now)`, `repository.save`, queries invalidated,
 *   `{ ok: true, value: savedGroup }`.
 *
 * It reads the group from the repository (not the query cache) so a stale
 * screen can never overwrite newer data.
 */
export function useGroupOperation(groupId: GroupId) {
  const { repository, sharedRefs, sharedGateway, sharedStore, viewers, now } =
    useServices();

  /** Who "you" are in this group, for the History of changes. */
  async function viewerMemberId(): Promise<string | null> {
    const choice = await viewers
      .get({ kind: 'group', id: groupId })
      .catch(() => null);
    return choice && 'memberId' in choice ? choice.memberId : null;
  }

  /** The History line for `prev` → `next`, or `null` when nothing visible changed. */
  function changeOf(
    prev: Group,
    next: Group,
    viewer: string | null
  ): NewSharedChange | null {
    const described = describeChange(prev, next);
    return described && { at: now(), viewerMemberId: viewer, ...described };
  }
  const queryClient = useQueryClient();

  /**
   * Adds offline: validated against the last version this phone saw, then
   * written without reading. Taking it back needs a connection.
   */
  async function runOfflineAdd(
    operation: GroupOperation
  ): Promise<OperationResult | null> {
    const current = sharedStore.getState(groupId).snapshot?.group;
    if (!current) return null;
    const applied = operation(current);
    if (!applied.ok) return applied;
    const entity = addedEntity(current, applied.value);
    if (!entity) return null;
    const gateway = await sharedGateway();
    const change = changeOf(current, applied.value, await viewerMemberId());
    sharedStore.trackOffline(
      groupId,
      entity,
      gateway.addOffline(groupId, entity, change ?? undefined)
    );
    return {
      ok: true,
      value: applied.value,
      previous: current,
      undo: async () => {
        toast.error(OFFLINE.message);
        return false;
      },
    };
  }

  /**
   * A Shared group (ADR 0015): the same operation inside a transaction on the
   * latest remote version. The live subscription brings the result, so there
   * is nothing to invalidate.
   */
  async function runShared(
    operation: GroupOperation,
    options: RunOptions
  ): Promise<OperationResult> {
    const knownOffline =
      Boolean(sharedStore.getState(groupId).outage) ||
      (typeof navigator !== 'undefined' && !navigator.onLine);
    if (options.offlineAdd && knownOffline) {
      const offline = await runOfflineAdd(operation);
      if (offline) return offline;
    }
    let domainError: DomainError | null = null;
    let previous: Group | null = null;
    let next: Group;
    try {
      const gateway = await sharedGateway();
      const viewer = await viewerMemberId();
      const transaction = gateway.transact(
        groupId,
        (current) => {
          previous = current;
          const applied = operation(current);
          domainError = applied.ok ? null : applied.error;
          // Unchanged: nothing is written.
          return applied.ok ? touch(applied.value, now()) : current;
        },
        {
          guard: options.guard,
          change: (current, next) => changeOf(current, next, viewer),
        }
      );
      // A connection that just dropped is not noticed at once, and a
      // transaction waits for the server: an add stops waiting and goes as a
      // Pending expense (same id, so a late commit is the same write).
      const result = await (options.offlineAdd
        ? withTimeout(transaction, ADD_WAIT_MS)
        : transaction);
      if (!result.ok) return { ok: false, error: CONFLICT };
      if (domainError) return { ok: false, error: domainError };
      if (!previous) throw new SharedGroupError('unavailable');
      next = result.group;
    } catch (error) {
      if (isOutage(error)) {
        sharedStore.reportOutage(
          groupId,
          error instanceof SharedGroupError &&
            error.code === 'resource-exhausted'
            ? 'quota'
            : 'offline'
        );
        if (options.offlineAdd) {
          const offline = await runOfflineAdd(operation);
          if (offline) return offline;
        }
      }
      const failure = sharedFailure(error);
      toast.error(failure.message);
      return { ok: false, error: failure };
    }
    const before: Group = previous;
    const undo = async (): Promise<boolean> => {
      try {
        const gateway = await sharedGateway();
        const viewer = await viewerMemberId();
        const result = await gateway.transact(groupId, () => before, {
          guard: (latest) => latest.updatedAt === next.updatedAt,
          change: (current, restored) => changeOf(current, restored, viewer),
        });
        if (!result.ok) {
          toast.error(UNDO_FAILED_MESSAGE);
          return false;
        }
      } catch (error) {
        toast.error(sharedFailure(error).message);
        return false;
      }
      toast.success('Cambio deshecho');
      return true;
    };
    return { ok: true, value: next, previous: before, undo };
  }

  const mutation = useMutation({
    mutationFn: async ({
      operation,
      options,
    }: {
      operation: GroupOperation;
      options: RunOptions;
    }): Promise<OperationResult> => {
      const ref = await sharedRefs.get(groupId).catch(() => null);
      if (ref) return runShared(operation, options);
      let current: Group | null;
      try {
        current = await repository.get(groupId);
      } catch {
        toast.error(SAVE_FAILED.message);
        return { ok: false, error: SAVE_FAILED };
      }
      if (!current) {
        toast.error(GROUP_NOT_FOUND.message);
        return { ok: false, error: GROUP_NOT_FOUND };
      }
      const result = operation(current);
      if (!result.ok) return result;
      const next = touch(result.value, now());
      try {
        await repository.save(next);
      } catch {
        toast.error(SAVE_FAILED.message);
        return { ok: false, error: SAVE_FAILED };
      }
      await queryClient.invalidateQueries({ queryKey: groupKeys.all });
      const undo = async (): Promise<boolean> => {
        let latest: Group | null;
        try {
          latest = await repository.get(groupId);
        } catch {
          toast.error(SAVE_FAILED.message);
          return false;
        }
        if (!latest || latest.updatedAt !== next.updatedAt) {
          toast.error(UNDO_FAILED_MESSAGE);
          return false;
        }
        try {
          await repository.save(current);
        } catch {
          toast.error(SAVE_FAILED.message);
          return false;
        }
        await queryClient.invalidateQueries({ queryKey: groupKeys.all });
        toast.success('Cambio deshecho');
        return true;
      };
      return { ok: true, value: next, previous: current, undo };
    },
  });

  return {
    run: (operation: GroupOperation, options: RunOptions = {}) =>
      mutation.mutateAsync({ operation, options }),
    isPending: mutation.isPending,
  };
}

export interface CreateGroupValues {
  name: string;
  /** Members to create: ids are injected by the caller (the form needs them to show avatars). */
  members: NewMemberInput[];
  /** Defaults to CLP. */
  currency?: CurrencyCode;
}

/** `create({ name, members, currency })` builds the group (time injected, avatar colors assigned) and saves it. */
export function useCreateGroup() {
  const { repository, now, newId } = useServices();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (
      values: CreateGroupValues
    ): Promise<Result<Group, OperationError>> => {
      const result = createGroup({
        id: newId(),
        name: values.name,
        members: values.members,
        currency: values.currency,
        now: now(),
      });
      if (!result.ok) return result;
      try {
        await repository.save(result.value);
      } catch {
        toast.error(SAVE_FAILED.message);
        return { ok: false, error: SAVE_FAILED };
      }
      await queryClient.invalidateQueries({ queryKey: groupKeys.all });
      track('group_created', {
        currency: result.value.currency,
        member_count: result.value.members.length,
      });
      return result;
    },
  });

  return {
    create: (values: CreateGroupValues) => mutation.mutateAsync(values),
    isPending: mutation.isPending,
  };
}

/** `remove(groupId)` resolves `true` when deleted, `false` after an error toast. */
export function useDeleteGroup() {
  const { repository, viewers } = useServices();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (groupId: GroupId): Promise<boolean> => {
      try {
        await repository.delete(groupId);
      } catch {
        toast.error('No pudimos eliminar el grupo. Inténtalo de nuevo.');
        return false;
      }
      // The choice of who you were in it goes with it (best effort).
      await viewers
        .clear({ kind: 'group', id: groupId })
        .catch(() => undefined);
      queryClient.removeQueries({ queryKey: viewerKeys.all });
      queryClient.removeQueries({ queryKey: groupKeys.detail(groupId) });
      await queryClient.invalidateQueries({ queryKey: groupKeys.list() });
      return true;
    },
  });

  return {
    remove: (groupId: GroupId) => mutation.mutateAsync(groupId),
    isPending: mutation.isPending,
  };
}
