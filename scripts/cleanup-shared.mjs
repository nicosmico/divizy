// Monthly cleanup of Shared groups (ADR 0015, issue #46). Firestore TTL needs
// the paid plan, so a GitHub Action runs this with the Admin SDK instead.
//
// Deletes:
// - groups whose `expireAt` passed (nobody opened them in 12 months), with
//   their subcollections (members, private, changes);
// - invites whose group no longer exists;
// - History entries (`changes`) whose `expireAt` passed.
//
// Usage: GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/cleanup-shared.mjs
// Against the emulator, FIRESTORE_EMULATOR_HOST is enough.

import { pathToFileURL } from 'node:url';

/**
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {Date} now
 * @returns {Promise<{ groups: number; invites: number; changes: number }>}
 */
export async function cleanupExpired(db, now) {
  const counts = { groups: 0, invites: 0, changes: 0 };

  const expired = await db
    .collection('groups')
    .where('expireAt', '<', now)
    .get();
  for (const group of expired.docs) {
    await db.recursiveDelete(group.ref);
    counts.groups++;
  }

  const invites = await db.collection('invites').get();
  const exists = new Map();
  for (const invite of invites.docs) {
    const groupId = invite.get('groupId');
    if (!exists.has(groupId)) {
      const snap =
        typeof groupId === 'string' && groupId !== ''
          ? await db.collection('groups').doc(groupId).get()
          : null;
      exists.set(groupId, Boolean(snap?.exists));
    }
    if (!exists.get(groupId)) {
      await invite.ref.delete();
      counts.invites++;
    }
  }

  const groups = await db.collection('groups').get();
  for (const group of groups.docs) {
    const old = await group.ref
      .collection('changes')
      .where('expireAt', '<', now)
      .get();
    for (const change of old.docs) {
      await change.ref.delete();
      counts.changes++;
    }
  }

  return counts;
}

async function main() {
  const { initializeApp, applicationDefault } =
    await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const projectId = process.env.FIREBASE_PROJECT_ID ?? 'divizy';
  const app = initializeApp(
    process.env.FIRESTORE_EMULATOR_HOST
      ? { projectId }
      : { projectId, credential: applicationDefault() }
  );
  const counts = await cleanupExpired(getFirestore(app), new Date());
  console.log(
    `Borrados: ${counts.groups} grupos, ${counts.invites} invites, ${counts.changes} cambios.`
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
