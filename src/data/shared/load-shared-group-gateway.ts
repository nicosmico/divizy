import type { SharedGroupGateway } from './shared-group-gateway';

let gateway: Promise<SharedGroupGateway> | undefined;

/**
 * The app's Firestore gateway, created once. Firebase is downloaded only the
 * first time this runs (its own chunk), when a Shared group is opened or
 * created.
 */
export function loadSharedGroupGateway(): Promise<SharedGroupGateway> {
  gateway ??= import('./firestore-shared-group-gateway')
    .then((m) => m.createFirestoreSharedGroupGateway())
    .catch((error: unknown) => {
      gateway = undefined;
      throw error;
    });
  return gateway;
}
