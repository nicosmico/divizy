import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  InMemorySharedBackend,
  type SharedGroupGateway,
  type SharedGroupSnapshot,
} from '@/data/shared';
import { makeExpense, makeGroup } from '@/domain/test-utils/fixtures';
import { sharedConnection } from './shared';
import { CACHE_TIMEOUT_MS, SharedGroupStore } from './shared-store';

const group = makeGroup({ members: ['Ana', 'Beto'] });

/** A gateway whose snapshots the test pushes by hand. */
function manualGateway() {
  let push: ((snapshot: SharedGroupSnapshot) => void) | null = null;
  const gateway = {
    subscribe: (
      _id: string,
      onSnapshot: (snapshot: SharedGroupSnapshot) => void
    ) => {
      push = onSnapshot;
      return () => undefined;
    },
  } as unknown as SharedGroupGateway;
  return {
    gateway,
    push: (fromCache: boolean) => {
      // Throws until the store has subscribed (for `vi.waitFor`).
      if (!push) throw new Error('not subscribed yet');
      push({ group, fromCache, hasPendingWrites: false });
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('SharedGroupStore: conexión', () => {
  it('la primera carga solo desde la caché cuenta como sin conexión después del timeout', async () => {
    vi.useFakeTimers();
    const { gateway, push } = manualGateway();
    const store = new SharedGroupStore(async () => gateway);
    store.watch('g1', () => undefined);
    await vi.waitFor(() => push(true));
    expect(store.getState('g1').outage).toBeUndefined();
    vi.advanceTimersByTime(CACHE_TIMEOUT_MS);
    expect(store.getState('g1').outage).toBe('offline');
    push(false);
    expect(store.getState('g1').outage).toBeUndefined();
  });

  it('desde la caché después de un snapshot del servidor cuenta de inmediato', async () => {
    const { gateway, push } = manualGateway();
    const store = new SharedGroupStore(async () => gateway);
    store.watch('g1', () => undefined);
    await vi.waitFor(() => push(false));
    push(true);
    expect(store.getState('g1').outage).toBe('offline');
  });

  it.each([
    [{}, true, 'online'],
    [{}, false, 'offline'],
    [{ outage: 'offline' as const }, true, 'offline'],
    [{ outage: 'quota' as const }, true, 'quota'],
    [{ outage: 'quota' as const }, false, 'quota'],
  ])('sharedConnection(%o, onLine=%s) = %s', (partial, online, expected) => {
    const state = { pending: [], addedOffline: [], failed: [], ...partial };
    expect(sharedConnection(state, online)).toBe(expected);
  });

  it('reportOutage con cuota deja el aviso de cuota hasta el próximo snapshot del servidor', async () => {
    const { gateway, push } = manualGateway();
    const store = new SharedGroupStore(async () => gateway);
    store.watch('g1', () => undefined);
    await vi.waitFor(() => push(false));
    store.reportOutage('g1', 'quota');
    expect(store.getState('g1').outage).toBe('quota');
    push(false);
    expect(store.getState('g1').outage).toBeUndefined();
  });
});

describe('SharedGroupStore: pendientes', () => {
  it('sigue un alta sin conexión hasta que el servidor la confirma o la rechaza', async () => {
    const backend = new InMemorySharedBackend();
    const phone = backend.phone('me');
    await phone.create(group);
    const store = new SharedGroupStore(async () => phone);
    store.watch('g1', () => undefined);
    const expense = makeExpense({ amount: 100, payer: 'Ana', among: ['Ana'] });
    let refuse: (error: Error) => void = () => undefined;
    let confirm: () => void = () => undefined;

    store.trackOffline(
      'g1',
      { kind: 'expense', expense },
      new Promise<void>((resolve) => (confirm = resolve))
    );
    expect(store.getState('g1').pending).toEqual(['e1']);
    confirm();
    await vi.waitFor(() => expect(store.getState('g1').pending).toEqual([]));
    expect(store.getState('g1').addedOffline).toEqual(['e1']);

    const other = { ...expense, id: 'e2' };
    store.trackOffline(
      'g1',
      { kind: 'expense', expense: other },
      new Promise<void>((_, reject) => (refuse = reject))
    );
    refuse(new Error('permission-denied'));
    await vi.waitFor(() =>
      expect(store.getState('g1').failed).toEqual([
        { kind: 'expense', expense: other },
      ])
    );
    store.forget('g1', 'e2');
    expect(store.getState('g1').failed).toEqual([]);
  });
});
