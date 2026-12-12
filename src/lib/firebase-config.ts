/**
 * Public web config of the Firebase project "divizy" (ADR 0015). These values
 * identify the project; they are not secrets. Access is enforced by the
 * Firestore security rules (firestore.rules), not by hiding this object.
 * App Check (reCAPTCHA v3) adds a check that requests come from this app.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDEcCnzlaE8inJG9frl1wbR1lis20tZKqY',
  authDomain: 'divizy.firebaseapp.com',
  projectId: 'divizy',
  storageBucket: 'divizy.firebasestorage.app',
  messagingSenderId: '116991232362',
  appId: '1:116991232362:web:6d4c72e9b5d491c755fd13',
} as const;

/**
 * reCAPTCHA v3 site key for App Check. Public (it ships in every page);
 * the secret key lives only in the Firebase console. Undefined: App Check off.
 */
export const recaptchaSiteKey: string | undefined = undefined;
