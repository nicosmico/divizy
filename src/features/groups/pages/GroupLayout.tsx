import {
  EllipsisVertical,
  History,
  Link2,
  LogOut,
  Pencil,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Suspense, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation, useParams } from 'react-router';

import { PageFallback } from '@/components/page-fallback';
import { TabNav } from '@/components/tab-nav';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { EntityIcon } from '@/features/icons';
import { ViewerSheet } from '@/features/members';
import { CopySnapshotButton } from '@/features/share/components/CopySnapshotButton';
import { ViewingAs } from '@/features/share/components/ViewingAs';
import { ReadOnlyContext } from '@/hooks/use-snapshot-view';
import { createSnapshot } from '@/domain';
import { InviteToEditDialog } from '@/features/shared/InviteToEditDialog';
import { SharedLinksDialog } from '@/features/shared/SharedLinksDialog';
import { HistoryDialog } from '@/features/shared/HistoryDialog';
import { LeaveGroupDialog } from '@/features/shared/LeaveGroupDialog';
import { SharedStatusNotices } from '@/features/shared/SharedStatusNotices';
import { sharedGroupsEnabled } from '@/lib/flags';
import { DeleteGroupDialog } from '../components/DeleteGroupDialog';
import { GroupNotFound } from '../components/GroupNotFound';
import { EXPIRED_GROUP_MESSAGE } from '../components/SharedGroupCard';
import { EditGroupDialog } from '../components/EditGroupDialog';
import {
  CurrentSharedContext,
  NEEDS_CONNECTION_MESSAGE,
  sharedConnection,
  SharedLiveContext,
  useGroup,
  useDailyRenewal,
  useOnline,
  useServices,
  ViewerProvider,
  type SharedLive,
} from '../data';

const VIEW_ONLY_COPY_NOTICE =
  'Se crea un grupo nuevo en tu teléfono con los gastos y pagos de ahora. Es una copia aparte: lo que cambies no le llega al grupo compartido, y lo que cambie el grupo no aparece en tu copia.';

const DAMAGED_GROUP_NOTICE =
  'Este grupo tiene datos dañados. Puedes ver lo que sí sirve y hacer una copia editable.';

const VIEW_ONLY_TABS = [
  { to: 'expenses', label: 'Gastos' },
  { to: 'balances', label: 'Saldos' },
];

const TABS = [
  { to: 'expenses', label: 'Gastos' },
  { to: 'balances', label: 'Saldos' },
  { to: 'members', label: 'Miembros' },
];

/** `/groups/:groupId`: group title and menu, tab navigation and the active tab. */
export function GroupLayout() {
  const { groupId = '' } = useParams();
  const { data: group, isPending, shared } = useGroup(groupId);
  const { now } = useServices();
  const { pathname } = useLocation();
  const online = useOnline();
  // A Shared group this phone can read: keep it from being deleted.
  useDailyRenewal(shared?.state.snapshot ? groupId : null);
  const sharedState = shared?.state;
  const live = useMemo<SharedLive>(
    () => ({
      connection: sharedState
        ? sharedConnection(sharedState, online)
        : 'online',
      pending: new Set(sharedState?.pending),
    }),
    [sharedState, online]
  );
  const offline = live.connection !== 'online';
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [showingLinks, setShowingLinks] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const [leaving, setLeaving] = useState(false);

  if (isPending) {
    return (
      <div className='grid grid-cols-[minmax(0,1fr)] gap-4' aria-busy='true'>
        <Skeleton className='h-10 w-2/3' />
        <Skeleton className='h-12' />
        <Skeleton className='h-32' />
      </div>
    );
  }
  if (!group) {
    return (
      <GroupNotFound
        message={
          shared?.state.error?.code === 'not-found'
            ? EXPIRED_GROUP_MESSAGE
            : undefined
        }
      />
    );
  }

  const ref = shared?.ref ?? null;
  const canInvite = !ref && sharedGroupsEnabled();
  // Opened with the link para ver, or the group's own data is broken.
  const viewOnly = ref?.role === 'view' || !!shared?.damaged;
  if (viewOnly && pathname.endsWith('/members')) {
    return <Navigate to={`/groups/${group.id}/expenses`} replace />;
  }

  return (
    <CurrentSharedContext.Provider value={ref}>
      <SharedLiveContext.Provider value={live}>
        <ReadOnlyContext.Provider value={viewOnly}>
          <ViewerProvider
            key={group.id}
            scope={{ kind: 'group', id: group.id }}
            members={group.members}
          >
            <div className='grid grid-cols-[minmax(0,1fr)] gap-4'>
              <div className='flex items-center justify-between gap-2'>
                <div className='flex min-w-0 items-center gap-3'>
                  <EntityIcon text={group.name} kind='group' size='header' />
                  <h1 className='min-w-0 text-2xl font-bold tracking-tight break-words'>
                    {group.name}
                  </h1>
                  {ref && (
                    <Users
                      role='img'
                      aria-label='Grupo compartido'
                      className='size-5 shrink-0 text-muted-foreground'
                    />
                  )}
                </div>
                {(!viewOnly || ref) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant='ghost'
                        size='icon'
                        aria-label='Opciones del grupo'
                        className='-mr-2 shrink-0'
                      >
                        <EllipsisVertical />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align='end'>
                      {!viewOnly && (
                        <DropdownMenuItem
                          disabled={offline}
                          onSelect={() => setRenaming(true)}
                        >
                          <Pencil /> Editar grupo
                        </DropdownMenuItem>
                      )}
                      {canInvite && (
                        <DropdownMenuItem onSelect={() => setInviting(true)}>
                          <UserPlus /> Invitar a editar
                        </DropdownMenuItem>
                      )}
                      {ref?.role === 'edit' && (
                        <DropdownMenuItem
                          disabled={offline}
                          onSelect={() => setShowingLinks(true)}
                        >
                          <Link2 /> Compartir links
                        </DropdownMenuItem>
                      )}
                      {ref && (
                        <DropdownMenuItem
                          onSelect={() => setShowingHistory(true)}
                        >
                          <History /> Historial de cambios
                        </DropdownMenuItem>
                      )}
                      {offline && (
                        <p className='px-2 py-1.5 text-xs text-muted-foreground'>
                          {NEEDS_CONNECTION_MESSAGE}
                        </p>
                      )}
                      {ref && (
                        <DropdownMenuItem
                          variant='destructive'
                          disabled={offline}
                          onSelect={() => setLeaving(true)}
                        >
                          <LogOut /> Salir del grupo
                        </DropdownMenuItem>
                      )}
                      {!ref && (
                        <DropdownMenuItem
                          variant='destructive'
                          onSelect={() => setDeleting(true)}
                        >
                          <Trash2 /> Eliminar grupo
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>

              {viewOnly && <ViewingAs />}

              {shared?.damaged && (
                <p
                  role='alert'
                  className='rounded-card border border-negative/40 bg-card p-3 text-sm font-medium'
                >
                  {DAMAGED_GROUP_NOTICE}
                </p>
              )}

              {shared && (
                <SharedStatusNotices
                  group={group}
                  state={shared.state}
                  invalid={shared.invalid}
                  connection={live.connection}
                  canEdit={ref?.role === 'edit' && !shared.damaged}
                />
              )}

              <TabNav tabs={viewOnly ? VIEW_ONLY_TABS : TABS} />

              <Suspense fallback={<PageFallback />}>
                <Outlet context={group} />
              </Suspense>

              {viewOnly && (
                <section
                  aria-label='Acciones del grupo'
                  className='mt-4 flex flex-col gap-3 border-t border-border/60 pt-6'
                >
                  <CopySnapshotButton
                    snapshot={createSnapshot(group, now())}
                    description={VIEW_ONLY_COPY_NOTICE}
                  />
                </section>
              )}

              <EditGroupDialog
                group={group}
                open={renaming}
                onOpenChange={setRenaming}
              />
              <DeleteGroupDialog
                group={group}
                open={deleting}
                onOpenChange={setDeleting}
              />
              {canInvite && (
                <InviteToEditDialog
                  group={group}
                  open={inviting}
                  onOpenChange={setInviting}
                  onShared={() => setShowingLinks(true)}
                />
              )}
              {ref?.role === 'edit' && (
                <SharedLinksDialog
                  group={group}
                  open={showingLinks}
                  onOpenChange={setShowingLinks}
                />
              )}
              {ref && (
                <HistoryDialog
                  group={group}
                  open={showingHistory}
                  onOpenChange={setShowingHistory}
                />
              )}
              {ref && (
                <LeaveGroupDialog
                  group={group}
                  open={leaving}
                  onOpenChange={setLeaving}
                />
              )}
              <ViewerSheet />
            </div>
          </ViewerProvider>
        </ReadOnlyContext.Provider>
      </SharedLiveContext.Provider>
    </CurrentSharedContext.Provider>
  );
}
