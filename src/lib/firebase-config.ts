/**
 * Public web config of the Firebase project "divizy" (ADR 0015). These values
 * identify the project; they are not secrets. Access is enforced by the
 * Firestore security rules (firestore.rules), not by hiding this object.
 * App Check (reCAPTCHA) is added before launch (issue #47).
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDEcCnzlaE8inJG9frl1wbR1lis20tZKqY',
  authDomain: 'divizy.firebaseapp.com',
  projectId: 'divizy',
  storageBucket: 'divizy.firebasestorage.app',
  messagingSenderId: '116991232362',
  appId: '1:116991232362:web:6d4c72e9b5d491c755fd13',
} as const;
