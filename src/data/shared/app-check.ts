/**
 * Hosts where the reCAPTCHA Enterprise key works (its allowed domains). PR previews
 * and localhost are left out: reCAPTCHA would reject them, and App Check is
 * not needed to try the app there.
 */
export const APP_CHECK_HOSTS: readonly string[] = [
  'divizy.web.app',
  'divizy.firebaseapp.com',
];

/** Whether to start App Check: only with a site key and on production. */
export function shouldUseAppCheck(
  siteKey: string | undefined,
  hostname: string
): boolean {
  return Boolean(siteKey) && APP_CHECK_HOSTS.includes(hostname);
}
