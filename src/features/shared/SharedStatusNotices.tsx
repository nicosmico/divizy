import { CloudOff, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ResponsiveDialog } from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import {
  formatAmount,
  removeExpense,
  removePayment,
  withoutMissingMembers,
  type Expense,
  type Group,
  type InvalidEntity,
} from '@/domain';
import { ExpenseDialog } from '@/features/expenses/components/ExpenseDialog';
import {
  useGroupOperation,
  useServices,
  type SharedConnection,
  type SharedGroupState,
} from '@/features/groups/data';
import type { OfflineEntity } from '@/data/shared';
import { track } from '@/lib/analytics';
import { plural } from '@/lib/plural';
import { invalidNoticeTitle } from './invalid-notice';

export const OFFLINE_NOTICE =
  'Sin conexión: los gastos que agregues se subirán cuando vuelva la señal.';
export const QUOTA_NOTICE =
  'Divizy no puede guardar en internet ahora; tus gastos nuevos se subirán más tarde.';
export const WRITE_REFUSED_MESSAGE = 'El grupo no aceptó este cambio.';

/** Expenses and payments already counted in analytics this session. */
const counted = new Set<string>();

/** A Pending expense or payment that did not make it into the group. */
type NotSaved =
  | { source: 'invalid'; entity: InvalidEntity }
  | { source: 'refused'; entity: OfflineEntity };

function entityOf(item: NotSaved): OfflineEntity {
  return item.entity;
}

function idOf(entity: OfflineEntity): string {
  return entity.kind === 'expense' ? entity.expense.id : entity.payment.id;
}

function describe(entity: OfflineEntity): string {
  return entity.kind === 'expense'
    ? `«${entity.expense.description}»`
    : 'Un pago';
}

/**
 * The notices of a Shared group that only this phone sees (spec, "Sin
 * conexión"): the connection is down, and which of its Pending expenses could
 * not be saved, with Revisar (the form with what no longer fits taken out)
 * and Descartar.
 */
export function SharedStatusNotices({
  group,
  state,
  invalid,
  connection,
  canEdit,
}: {
  group: Group;
  state: SharedGroupState;
  invalid: InvalidEntity[];
  connection: SharedConnection;
  /** Edit link: Revisar, Descartar and Eliminar. */
  canEdit: boolean;
}) {
  const { sharedStore } = useServices();
  const operation = useGroupOperation(group.id);
  const [reviewing, setReviewing] = useState<Expense | null>(null);
  const [viewing, setViewing] = useState<InvalidEntity | null>(null);

  const mine = new Set(state.addedOffline);
  // Someone else's (or older) invalid data: set aside for everyone (#43).
  const others = invalid.filter((e) => !mine.has(idOf(e)));

  async function remove(entity: InvalidEntity) {
    const id = idOf(entity);
    await operation.run((g) =>
      entity.kind === 'expense' ? removeExpense(g, id) : removePayment(g, id)
    );
  }

  const notSaved: NotSaved[] = [
    ...invalid
      .filter((e) => mine.has(idOf(e)))
      .map((entity): NotSaved => ({ source: 'invalid', entity })),
    ...state.failed.map((entity): NotSaved => ({ source: 'refused', entity })),
  ];

  // Counted once per expense or payment and session (ADR 0012: no ids sent).
  const notSavedIds = notSaved.map((item) => idOf(item.entity)).join(',');
  const othersIds = others.map(idOf).join(',');
  useEffect(() => {
    for (const id of notSavedIds.split(',').filter(Boolean)) {
      if (counted.has(id)) continue;
      counted.add(id);
      track('pending_expense_rejected');
    }
  }, [notSavedIds]);
  useEffect(() => {
    for (const id of othersIds.split(',').filter(Boolean)) {
      if (counted.has(id)) continue;
      counted.add(id);
      track('invalid_expense_shown');
    }
  }, [othersIds]);

  async function discard(item: NotSaved) {
    const entity = entityOf(item);
    const id = idOf(entity);
    if (item.source === 'invalid') {
      const result = await operation.run((g) =>
        entity.kind === 'expense' ? removeExpense(g, id) : removePayment(g, id)
      );
      if (!result.ok) return;
    }
    sharedStore.forget(group.id, id);
  }

  return (
    <>
      {connection !== 'online' && (
        <p
          role='status'
          className='flex items-start gap-2 rounded-card border bg-card px-3 py-2.5 text-sm'
        >
          <CloudOff
            aria-hidden='true'
            className='mt-0.5 size-4 shrink-0 text-muted-foreground'
          />
          {connection === 'quota' ? QUOTA_NOTICE : OFFLINE_NOTICE}
        </p>
      )}
      {others.length > 0 && (
        <section
          role='alert'
          aria-label='Datos inválidos'
          className='grid gap-3 rounded-card border border-negative/40 bg-card p-3 text-sm'
        >
          <p className='flex items-center gap-2 font-medium'>
            <TriangleAlert
              aria-hidden='true'
              className='size-4 shrink-0 text-negative'
            />
            {invalidNoticeTitle(others)}
          </p>
          <ul className='grid gap-3'>
            {others.map((entity) => (
              <li key={idOf(entity)} className='grid gap-2'>
                <p className='break-words'>
                  {describe(entity)}: {entity.error.message}
                </p>
                <div className='flex flex-wrap gap-2'>
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => setViewing(entity)}
                  >
                    Ver
                  </Button>
                  {canEdit && (
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={connection !== 'online' || operation.isPending}
                      onClick={() => void remove(entity)}
                    >
                      Eliminar
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {canEdit && notSaved.length > 0 && (
        <section
          role='alert'
          aria-label='Cambios que no se pudieron guardar'
          className='grid gap-3 rounded-card border border-negative/40 bg-card p-3 text-sm'
        >
          <p className='flex items-center gap-2 font-medium'>
            <TriangleAlert
              aria-hidden='true'
              className='size-4 shrink-0 text-negative'
            />
            {notSaved.length === 1
              ? `1 ${notSaved[0]!.entity.kind === 'expense' ? 'gasto' : 'pago'} no se pudo guardar`
              : `${plural(notSaved.length, 'cambio', 'cambios')} no se pudieron guardar`}
          </p>
          <ul className='grid gap-3'>
            {notSaved.map((item) => {
              const entity = entityOf(item);
              const reason =
                item.source === 'invalid'
                  ? item.entity.error.message
                  : WRITE_REFUSED_MESSAGE;
              return (
                <li key={idOf(entity)} className='grid gap-2'>
                  <p className='break-words'>
                    {describe(entity)}: {reason}
                  </p>
                  <div className='flex flex-wrap gap-2'>
                    {item.source === 'invalid' &&
                      item.entity.kind === 'expense' && (
                        <Button
                          size='sm'
                          variant='secondary'
                          disabled={connection !== 'online'}
                          onClick={() =>
                            item.entity.kind === 'expense' &&
                            setReviewing(
                              withoutMissingMembers(group, item.entity.expense)
                            )
                          }
                        >
                          Revisar
                        </Button>
                      )}
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={
                        item.source === 'invalid' && connection !== 'online'
                      }
                      onClick={() => void discard(item)}
                    >
                      Descartar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <InvalidEntityDialog
        group={group}
        entity={viewing}
        onClose={() => setViewing(null)}
      />
      <ExpenseDialog
        group={group}
        target={reviewing}
        // Once saved it passes the domain and leaves the notice by itself.
        onClose={() => setReviewing(null)}
      />
    </>
  );
}

/** Read-only view of an expense or payment that is not being counted. */
function InvalidEntityDialog({
  group,
  entity,
  onClose,
}: {
  group: Group;
  entity: InvalidEntity | null;
  onClose: () => void;
}) {
  if (!entity) return null;
  const nameOf = (id: string) =>
    group.members.find((m) => m.id === id)?.name ?? 'alguien que ya no está';
  const rows: [string, string][] =
    entity.kind === 'expense'
      ? [
          ['Descripción', entity.expense.description],
          ['Monto', formatAmount(entity.expense.amount, group.currency)],
          ['Pagó', nameOf(entity.expense.payerId)],
          [
            'Entre',
            entity.expense.split.participantIds.map(nameOf).join(', ') ||
              'nadie',
          ],
          ['Fecha', entity.expense.date],
        ]
      : [
          ['Monto', formatAmount(entity.payment.amount, group.currency)],
          ['De', nameOf(entity.payment.fromId)],
          ['Para', nameOf(entity.payment.toId)],
          ['Fecha', entity.payment.date],
        ];
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={entity.kind === 'expense' ? 'Gasto no contado' : 'Pago no contado'}
      description={entity.error.message}
    >
      <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 pb-2 text-sm'>
        {rows.map(([label, value]) => (
          <div key={label} className='contents'>
            <dt className='text-muted-foreground'>{label}</dt>
            <dd className='break-words'>{value}</dd>
          </div>
        ))}
      </dl>
    </ResponsiveDialog>
  );
}
