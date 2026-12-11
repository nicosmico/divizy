/**
 * Shared groups (ADR 0015) are hidden until launch: build with
 * `VITE_SHARED_GROUPS=true` to show «Invitar a editar».
 */
export function sharedGroupsEnabled(): boolean {
  return import.meta.env.VITE_SHARED_GROUPS === 'true';
}
