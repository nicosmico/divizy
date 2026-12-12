import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { setRecordPayments, type Group } from '@/domain';
import {
  isInfrastructureError,
  useGroupOperation,
  useNeedsConnection,
} from '@/features/groups/data';
import { track } from '@/lib/analytics';
import {
  dismissPaymentsCard,
  isPaymentsCardDismissed,
} from '../payments-card-storage';

/**
 * One-time invitation to turn on "Registrar pagos" (ADR 0014), shown in Saldos
 * only while it is off and the group has suggested transfers. "Ahora no" hides
 * it for good on this device, for this group.
 */
export function RecordPaymentsCard({ group }: { group: Group }) {
  const operation = useGroupOperation(group.id);
  const needsConnection = useNeedsConnection();
  const [dismissed, setDismissed] = useState(() =>
    isPaymentsCardDismissed(group.id)
  );
  if (dismissed) return null;

  async function enable() {
    const result = await operation.run((g) => setRecordPayments(g, true));
    if (result.ok) {
      track('payments_enabled', { source: 'balances_card' });
      toast.success('Registrar pagos activado');
    } else if (!isInfrastructureError(result.error)) {
      toast.error(result.error.message);
    }
  }

  return (
    <Card
      role='region'
      aria-labelledby='payments-card-title'
      className='gap-3 p-4'
    >
      <div className='grid gap-1'>
        <h2 id='payments-card-title' className='font-semibold'>
          ¿Van a ir pagando de a poco?
        </h2>
        <p className='text-sm text-muted-foreground'>
          Activa «Registrar pagos» para anotar las transferencias que ya se
          hicieron y que los saldos queden al día. Es útil en viajes largos o
          para los gastos de la casa.
        </p>
      </div>
      <div className='flex flex-wrap justify-end gap-2'>
        <Button
          variant='ghost'
          onClick={() => {
            dismissPaymentsCard(group.id);
            track('payments_card_dismissed');
            setDismissed(true);
          }}
        >
          Ahora no
        </Button>
        <Button
          disabled={operation.isPending || needsConnection}
          onClick={() => void enable()}
        >
          Activar
        </Button>
      </div>
    </Card>
  );
}
