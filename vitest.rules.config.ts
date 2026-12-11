import { defineConfig } from 'vitest/config';

/**
 * Firestore security rules against the emulator (`npm run test:rules`, which
 * starts it with `firebase emulators:exec`). Plain Node, one file at a time:
 * every test clears the same emulator database.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['firestore-tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
