import { Link } from 'react-router';

import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { SharedGroupRef } from '@/data/shared';
import { useSharedGroupState } from '../data';
import { GroupCard } from './GroupCard';

/** A Shared group in Mis grupos, with its live data. */
export function SharedGroupCard({ sharedRef }: { sharedRef: SharedGroupRef }) {
  const { snapshot, error } = useSharedGroupState(sharedRef.groupId);
  if (snapshot) return <GroupCard group={snapshot.group} shared />;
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
