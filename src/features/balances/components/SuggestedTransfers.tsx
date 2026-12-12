import { ArrowRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ViewerName } from '@/components/viewer-name';
import {
  addPayment,
  formatAmount,
  isRecordingPayments,
  viewerFirst,
  type Group,
  type SuggestedTransfer,
} from '@/domain';
import {
  isInfrastructureError,
  useGroupOperation,
  useNeedsConnection,
  useServices,
  useViewer,
} from '@/features/groups/data';
import { MemberAvatar, useMemberMoods } from '@/features/members';
import { useReadOnly } from '@/hooks/use-snapshot-view';
import { track } from '@/lib/analytics';
import { todayLocal } from '@/lib/dates';

/**
 * What to do to settle up, with "Marcar como pagado" on each transfer (only when
 * the group records payments, ADR 0014, and never in the read-only view of a
 * snapshot, where it is only the list).
 */
export function SuggestedTransfers({
  group,
  transfers,
}: {
  group: Group;
  transfers: SuggestedTransfer[];
}) {
  const readOnly = useReadOnly();
  const canMarkPaid = !readOnly && isRecordingPayments(group);
  const [paying, setPaying] = useState<SuggestedTransfer | null>(null);
  const moods = useMemberMoods(group);
  const { viewerId } = useViewer();
  const nameOf = (id: string) => group.members.find((m) => m.id === id);
  const needsConnection = useNeedsConnection();
  // Yours first, whether you pay or receive; the rest keep their order.
  const ordered = viewerFirst(
    transfers,
    viewerId,
    (t) => t.fromId === viewerId || t.toId === viewerId
  );

  return (
    <section aria-labelledby='transfers-heading' className='grid gap-2'>
      <h2 id='transfers-heading' className='text-sm font-semibold'>
        Para quedar al día
      </h2>
      <ul className='grid gap-2'>
        {ordered.map((t) => {
          const from = nameOf(t.fromId);
          const to = nameOf(t.toId);
          if (!from || !to) return null;
          return (
            <li key={`${t.fromId}-${t.toId}`}>
              <Card className='gap-3'>
                <div className='flex items-center gap-2'>
                  <MemberAvatar member={from} mood={moods.get(from.id)} />
                  <ArrowRight
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                  <MemberAvatar member={to} mood={moods.get(to.id)} />
                  <p className='min-w-0 flex-1 text-right text-xl font-bold tabular-nums'>
                    {formatAmount(t.amount, group.currency)}
                  </p>
                </div>
                <p className='font-medium break-words'>
                  <ViewerName
                    name={from.name}
                    isViewer={from.id === viewerId}
                  />{' '}
                  → <ViewerName name={to.name} isViewer={to.id === viewerId} />
                </p>
                {canMarkPaid && (
                  <Button
                    variant='accent'
                    aria-label={`Marcar como pagado: ${from.name} le transfiere ${formatAmount(t.amount, group.currency)} a ${to.name}`}
                    disabled={needsConnection}
                    onClick={() => setPaying(t)}
                  >
                    Marcar como pagado
                  </Button>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      {canMarkPaid && (
        <ConfirmPayment
          key={paying ? `${paying.fromId}-${paying.toId}` : 'none'}
          group={group}
          transfer={paying}
          onClose={() => setPaying(null)}
        />
      )}
    </section>
  );
}

function ConfirmPayment({
  group,
  transfer,
  onClose,
}: {
  group: Group;
  transfer: SuggestedTransfer | null;
  onClose: () => void;
}) {
  const { now, newId } = useServices();
  const operation = useGroupOperation(group.id);
  const needsConnection = useNeedsConnection();
  const [error, setError] = useState<string>();
  // One payment per confirmation, even with a double click.
  const confirming = useRef(false);
  if (!transfer) return null;
  const from = group.members.find((m) => m.id === transfer.fromId);
  const to = group.members.find((m) => m.id === transfer.toId);
  if (!from || !to) return null;

  async function confirm(t: SuggestedTransfer) {
    if (confirming.current) return;
    confirming.current = true;
    const result = await operation.run((g) =>
      addPayment(g, {
        id: newId(),
        fromId: t.fromId,
        toId: t.toId,
        amount: t.amount,
        date: todayLocal(),
        createdAt: now(),
      })
    );
    if (result.ok) {
      track('payment_recorded');
      toast.success('Pago registrado');
      onClose();
    } else if (isInfrastructureError(result.error)) {
      onClose();
    } else {
      confirming.current = false;
      setError(result.error.message);
    }
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            ¿{from.name} le transfirió{' '}
            {formatAmount(transfer.amount, group.currency)} a {to.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Se registrará un pago por ese monto y los saldos se actualizarán.
            Podrás eliminarlo desde Pagos registrados.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role='alert' className='text-sm text-negative'>
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={operation.isPending || needsConnection}
            onClick={(event) => {
              event.preventDefault();
              void confirm(transfer);
            }}
          >
            Sí, registrar pago
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
