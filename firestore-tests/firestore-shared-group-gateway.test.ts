/**
 * The gateway contract against the Firestore and Auth emulators, with the
 * real rules (`npm run test:rules`). Every phone is its own Firebase app, so
 * its own anonymous user and its own cache.
 */
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  disableNetwork,
  enableNetwork,
  initializeFirestore,
  terminate,
} from 'firebase/firestore';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { FirestoreSharedGroupGateway } from '@/data/shared/firestore-shared-group-gateway';
import { describeSharedGroupGatewayContract } from '@/data/shared/shared-group-gateway.contract';

const PROJECT = 'demo-divizy';
const [firestoreHost, firestorePort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
).split(':');
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

let apps: FirebaseApp[] = [];
let phoneCount = 0;

beforeAll(async () => {
  // Loads the rules into the emulator (the same file CI deploys).
  const env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  await env.clearFirestore();
  await env.cleanup();
});

afterEach(async () => {
  const done = apps;
  apps = [];
  await Promise.all(
    done.map(async (app) => {
      await terminate(initializeFirestoreFor(app)).catch(() => undefined);
      await deleteApp(app);
    })
  );
});

afterAll(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
});

const firestores = new WeakMap<
  FirebaseApp,
  ReturnType<typeof initializeFirestore>
>();

function initializeFirestoreFor(app: FirebaseApp) {
  let db = firestores.get(app);
  if (!db) {
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
    connectFirestoreEmulator(db, firestoreHost, Number(firestorePort));
    firestores.set(app, db);
  }
  return db;
}

describeSharedGroupGatewayContract('FirestoreSharedGroupGateway', () => ({
  phone() {
    const app = initializeApp(
      { projectId: PROJECT, apiKey: 'demo-key', appId: 'demo-app' },
      `phone-${++phoneCount}`
    );
    apps.push(app);
    const firestore = initializeFirestoreFor(app);
    const auth = getAuth(app);
    connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
    return {
      gateway: new FirestoreSharedGroupGateway({ firestore, auth }),
      setOnline: (online: boolean) =>
        online ? enableNetwork(firestore) : disableNetwork(firestore),
    };
  },
}));
