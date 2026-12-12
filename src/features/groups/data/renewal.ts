import { useEffect } from 'react';

import type { GroupId } from '@/domain';
import { todayLocal } from '@/lib/dates';
import { useServices } from './services';

/** Local day of the last renewal of each Shared group on this phone. */
export const RENEWAL_KEY = 'divizy.renewed';

/** At most once per local calendar day. */
export function renewalDue(lastDay: string | undefined, now: string): boolean {
  return lastDay !== todayLocal(new Date(now));
}

function readLog(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(RENEWAL_KEY) ?? '{}'
    );
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function writeDay(groupId: GroupId, day: string): void {
  try {
    localStorage.setItem(
      RENEWAL_KEY,
      JSON.stringify({ ...readLog(), [groupId]: day })
    );
  } catch {
    // Without storage it just renews again next time.
  }
}

/**
 * Opening a Shared group keeps it alive (ADR 0015): once a day per phone, its
 * deletion date and this phone's member doc move to 12 months from now. A
 * failure (offline) is silent; the next opening tries again.
 */
export function useDailyRenewal(groupId: GroupId | null): void {
  const { sharedGateway, now } = useServices();
  useEffect(() => {
    if (!groupId) return;
    const at = now();
    if (!renewalDue(readLog()[groupId], at)) return;
    void sharedGateway()
      .then((gateway) => gateway.renew(groupId))
      .then(
        () => writeDay(groupId, todayLocal(new Date(at))),
        () => undefined
      );
  }, [groupId, sharedGateway, now]);
}
