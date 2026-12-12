import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { SharedGroupError, type SharedGroupRef } from '@/data/shared';
import { sharedKeys, useServices } from '@/features/groups/data';
import { track } from '@/lib/analytics';

export const LINK_EXPIRED_MESSAGE =
  'Este link ya no sirve. Pídele uno nuevo a alguien del grupo.';
export const FIRST_OPEN_OFFLINE_MESSAGE =
  'Necesitas conexión para abrir este grupo por primera vez.';

type JoinState =
  | { status: 'joining' }
  | { status: 'joined'; ref: SharedGroupRef }
  | { status: 'failed'; message: string };

/**
 * `/g/:code`: enters a Shared group with one of its links (ADR 0015). Signs
 * in anonymously, creates this phone's member doc with the link's role and
 * saves the reference, then opens the group.
 */
export function JoinSharedPage() {
  const { code = '' } = useParams();
  const { sharedGateway, sharedRefs } = useServices();
  const queryClient = useQueryClient();
  const [state, setState] = useState<JoinState>({ status: 'joining' });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const gateway = await sharedGateway();
        const ref = await gateway.join(code);
        await sharedRefs.set(ref);
        await queryClient.invalidateQueries({ queryKey: sharedKeys.refs() });
        track('shared_group_joined', { role: ref.role });
        if (!cancelled) setState({ status: 'joined', ref });
      } catch (error) {
        if (cancelled) return;
        // Already in this group on this phone and now offline: just open it.
        const known = (await sharedRefs.list().catch(() => [])).find(
          (r) => r.code === code
        );
        if (known) {
          setState({ status: 'joined', ref: known });
          return;
        }
        const notFound =
          error instanceof SharedGroupError && error.code === 'not-found';
        setState({
          status: 'failed',
          message: notFound ? LINK_EXPIRED_MESSAGE : FIRST_OPEN_OFFLINE_MESSAGE,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, sharedGateway, sharedRefs, queryClient]);

  if (state.status === 'joined') {
    return <Navigate to={`/groups/${state.ref.groupId}/expenses`} replace />;
  }
  if (state.status === 'failed') {
    return (
      <Card className='items-center gap-3 py-8 text-center'>
        <h1 className='text-lg font-semibold'>No pudimos abrir el grupo</h1>
        <p className='max-w-xs text-sm text-muted-foreground'>
          {state.message}
        </p>
        <Link to='/' className='font-medium underline underline-offset-2'>
          Ir a Mis grupos
        </Link>
      </Card>
    );
  }
  return (
    <div className='grid gap-3' aria-busy='true' aria-label='Abriendo el grupo'>
      <Skeleton className='h-10 w-2/3' />
      <Skeleton className='h-12' />
      <Skeleton className='h-32' />
    </div>
  );
}
