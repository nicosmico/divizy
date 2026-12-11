import { describe, expect, it } from 'vitest';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { CURRENT_VERSION } from './schema';
import { parseDocument } from './migrations';

/**
 * ADR 0015: expenses and payments carry an optional `revision`. It did not
 * need a new document version: without it, an entity reads as revision 0.
 */
describe('revisión de gastos y pagos en el documento guardado', () => {
  const doc = (groups: unknown[]) =>
    JSON.stringify({ version: CURRENT_VERSION, groups, snapshots: [] });

  const group = () =>
    makeGroup({
      members: ['Ana', 'Beto'],
      expenses: [{ amount: 1000, payer: 'Ana', among: ['Ana', 'Beto'] }],
      payments: [{ from: 'Beto', to: 'Ana', amount: 500 }],
    });

  it('un gasto guardado sin revisión se lee sin el campo', () => {
    const parsed = parseDocument(doc([group()]));
    expect(parsed.ok && parsed.document.groups[0].expenses[0].revision).toBe(
      undefined
    );
  });

  it('la revisión se guarda y se lee igual', () => {
    const g = group();
    g.expenses[0] = { ...g.expenses[0], revision: 3 };
    g.payments[0] = { ...g.payments[0], revision: 2 };
    const parsed = parseDocument(doc([g]));
    expect(parsed).toMatchObject({ ok: true, rejected: [] });
    expect(parsed.ok && parsed.document.groups[0].expenses[0].revision).toBe(3);
    expect(parsed.ok && parsed.document.groups[0].payments[0].revision).toBe(2);
  });

  it.each([-1, 1.5, '2'])(
    'una revisión inválida (%s) deja el grupo fuera',
    (revision) => {
      const g = group();
      const parsed = parseDocument(
        doc([{ ...g, expenses: [{ ...g.expenses[0], revision }] }])
      );
      expect(parsed.ok && parsed.document.groups).toEqual([]);
    }
  );
});
