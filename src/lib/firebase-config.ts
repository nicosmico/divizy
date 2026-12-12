/**
 * Public web config of the Firebase project "divizy" (ADR 0015). These values
 * identify the project; they are not secrets. Access is enforced by the
 * Firestore security rules (firestore.rules), not by hiding this object.
 * App Check (reCAPTCHA Enterprise) adds a check that requests come from this app.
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
 * reCAPTCHA Enterprise (Fraud Defense) site key for App Check, registered for
 * the web app in the Firebase console. Public: it ships in every page.
 * Allowed domains: divizy.web.app and divizy.firebaseapp.com.
 */
export const recaptchaSiteKey: string | undefined =
  '6LcsIkYuAAAAAH_b1haViCNMPfU6f0uPhnfASryZ';
