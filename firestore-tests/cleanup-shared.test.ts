import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import {
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// @ts-expect-error -- plain ESM script without types
import { cleanupExpired } from '../scripts/cleanup-shared.mjs';

const NOW = new Date('2026-12-12T12:00:00.000Z');
const past = Timestamp.fromDate(new Date('2026-12-01T00:00:00.000Z'));
const future = Timestamp.fromDate(new Date('2027-12-01T00:00:00.000Z'));

let app: App;
let db: Firestore;

beforeAll(() => {
  app = initializeApp({ projectId: 'demo-divizy' }, 'cleanup-test');
  db = getFirestore(app);
});

afterAll(async () => {
  await deleteApp(app);
});

beforeEach(async () => {
  for (const name of ['groups', 'invites']) {
    const snap = await db.collection(name).get();
    for (const d of snap.docs) await db.recursiveDelete(d.ref);
  }
});

async function seedGroup(id: string, expireAt: Timestamp) {
  const ref = db.collection('groups').doc(id);
  await ref.set({ name: id, expireAt });
  await ref.collection('members').doc('u1').set({ role: 'edit', expireAt });
  await ref
    .collection('private')
    .doc('links')
    .set({ editCode: `${id}E` });
  await ref.collection('changes').doc('old').set({ expireAt: past });
  await ref.collection('changes').doc('new').set({ expireAt: future });
  await db.collection('invites').doc(`${id}E`).set({ groupId: id, expireAt });
}

describe('cleanup-shared', () => {
  it('borra lo vencido y deja lo vigente', async () => {
    await seedGroup('viejo', past);
    await seedGroup('vivo', future);
    await db
      .collection('invites')
      .doc('huerfano')
      .set({ groupId: 'nunca-existio', expireAt: future });

    const counts = await cleanupExpired(db, NOW);
    expect(counts).toEqual({ groups: 1, invites: 2, changes: 1 });

    expect((await db.doc('groups/viejo').get()).exists).toBe(false);
    expect((await db.collection('groups/viejo/members').get()).empty).toBe(
      true
    );
    expect((await db.doc('groups/viejo/private/links').get()).exists).toBe(
      false
    );
    expect((await db.doc('invites/viejoE').get()).exists).toBe(false);
    expect((await db.doc('invites/huerfano').get()).exists).toBe(false);

    expect((await db.doc('groups/vivo').get()).exists).toBe(true);
    expect((await db.doc('groups/vivo/members/u1').get()).exists).toBe(true);
    expect((await db.doc('invites/vivoE').get()).exists).toBe(true);
    expect((await db.doc('groups/vivo/changes/old').get()).exists).toBe(false);
    expect((await db.doc('groups/vivo/changes/new').get()).exists).toBe(true);
  });

  it('sin nada vencido no borra nada', async () => {
    await seedGroup('vivo', future);
    await db.doc('groups/vivo/changes/old').delete();
    expect(await cleanupExpired(db, NOW)).toEqual({
      groups: 0,
      invites: 0,
      changes: 0,
    });
  });
});
