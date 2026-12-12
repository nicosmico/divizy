import type { OfflineEntity } from '@/data/shared';

/** «1 gasto tiene datos inválidos y no se está contando», and its plurals. */
export function invalidNoticeTitle(entities: OfflineEntity[]): string {
  const expenses = entities.filter((e) => e.kind === 'expense').length;
  const n = entities.length;
  const noun =
    expenses === n
      ? n === 1
        ? 'gasto'
        : 'gastos'
      : expenses === 0
        ? n === 1
          ? 'pago'
          : 'pagos'
        : 'registros';
  return n === 1
    ? `1 ${noun} tiene datos inválidos y no se está contando`
    : `${n} ${noun} tienen datos inválidos y no se están contando`;
}
