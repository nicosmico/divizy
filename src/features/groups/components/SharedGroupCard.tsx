import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { SharedGroupRef } from '@/data/shared';
import { useForgetSharedRef, useSharedGroupState } from '../data';
import { GroupCard } from './GroupCard';

export const EXPIRED_GROUP_MESSAGE =
  'Este grupo se borró porque nadie lo abrió en 12 meses.';

/** A Shared group in Mis grupos, with its live data. */
export function SharedGroupCard({ sharedRef }: { sharedRef: SharedGroupRef }) {
  const { snapshot, error } = useSharedGroupState(sharedRef.groupId);
  const forget = useForgetSharedRef();
  if (snapshot) return <GroupCard group={snapshot.group} shared />;
  if (error?.code === 'not-found') {
    return (
      <Card className='flex-row items-center justify-between gap-3 rounded-card p-[1.125rem] text-sm text-muted-foreground'>
        <p>{EXPIRED_GROUP_MESSAGE}</p>
        <Button
          variant='outline'
          size='sm'
          className='shrink-0'
          onClick={() => void forget(sharedRef.groupId)}
        >
          Quitar
        </Button>
      </Card>
    );
  }
  if (error) {
    return (
      <Link
        to={`/groups/${sharedRef.groupId}`}
        className='block rounded-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40'
      >
        <Card className='rounded-card p-[1.125rem] text-sm text-muted-foreground'>
          {error.code === 'unavailable' || error.code === 'resource-exhausted'
            ? 'Grupo compartido: necesitas conexión para verlo.'
            : 'Este grupo compartido ya no está disponible.'}
        </Card>
      </Link>
    );
  }
  return <Skeleton className='h-28' aria-label='Cargando grupo compartido' />;
}
