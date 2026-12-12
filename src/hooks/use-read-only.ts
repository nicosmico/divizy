import { createContext, useContext } from 'react';

/**
 * `true` inside a Shared group opened with its link para ver, or a damaged
 * one (ADR 0015). The tabs of a group (Gastos, Saldos) read it and hide every
 * control that edits, instead of being copied.
 */
export const ReadOnlyContext = createContext(false);

/** `true` while the screen cannot edit. */
export function useReadOnly(): boolean {
  return useContext(ReadOnlyContext);
}
