import { ResponsiveDialog } from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { changeSentence, type Group } from '@/domain';
import { useServices, useSharedChanges } from '@/features/groups/data';
import { formatAgo } from '@/lib/dates';

/**
 * «Historial de cambios» of a Shared group (ADR 0015): newest first, 50 at a
 * time. Says which member each phone had chosen as Viewer, or «Alguien».
 */
export function HistoryDialog({
  group,
  open,
  onOpenChange,
}: {
  group: Group;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { now } = useServices();
  const changes = useSharedChanges(group.id, open);
  const nameOf = (id: string | null) =>
    group.members.find((m) => m.id === id)?.name ?? null;
  const items = changes.data?.pages.flat() ?? [];
  const reference = now();

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Historial de cambios'
      description='Quién hizo qué en este grupo, del más nuevo al más viejo.'
    >
      <div className='grid gap-3 pb-1'>
        {changes.isPending ? (
          <div className='grid gap-2' aria-busy='true'>
            <Skeleton className='h-10' />
            <Skeleton className='h-10' />
          </div>
        ) : changes.isError ? (
          <p role='alert' className='text-sm text-muted-foreground'>
            Necesitas conexión para ver el historial.
          </p>
        ) : items.length === 0 ? (
          <p className='text-sm text-muted-foreground'>
            Todavía no hay cambios.
          </p>
        ) : (
          <ol
            aria-label='Cambios'
            className='grid max-h-[60svh] gap-2 overflow-y-auto overscroll-contain'
          >
            {items.map((change) => (
              <li
                key={change.id}
                className='rounded-tile border bg-card px-3 py-2 text-sm'
              >
                <span className='break-words'>
                  {changeSentence(
                    change.summary,
                    nameOf(change.viewerMemberId)
                  )}
                </span>
                <span className='text-muted-foreground'>
                  {' · '}
                  <time dateTime={change.at}>
                    {formatAgo(change.at, reference)}
                  </time>
                </span>
              </li>
            ))}
          </ol>
        )}
        {changes.hasNextPage && (
          <Button
            variant='outline'
            disabled={changes.isFetchingNextPage}
            onClick={() => void changes.fetchNextPage()}
          >
            Ver más
          </Button>
        )}
      </div>
    </ResponsiveDialog>
  );
}
