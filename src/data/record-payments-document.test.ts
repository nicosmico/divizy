import { describe, expect, it } from 'vitest';
import { isRecordingPayments } from '@/domain';
import { makeGroup } from '@/domain/test-utils/fixtures';
import { CURRENT_VERSION } from './schema';
import { parseDocument } from './migrations';

/**
 * ADR 0014: `recordPayments` did not need a new document version. A stored
 * group without it reads as `false` (`default` in `groupSchema`), the way
 * `currency` did in ADR 0009.
 */
describe('registrar pagos en el documento guardado', () => {
  const doc = (groups: unknown[]) =>
    JSON.stringify({ version: CURRENT_VERSION, groups });

  const withoutFlag = (group: object) => {
    const copy: Record<string, unknown> = { ...group };
    delete copy.recordPayments;
    return copy;
  };

  it('un grupo guardado sin el campo se lee con registrar pagos apagado', () => {
    const group = makeGroup({
      members: ['Ana', 'Beto'],
      expenses: [{ amount: 12_000, payer: 'Ana', among: ['Ana', 'Beto'] }],
    });
    const parsed = parseDocument(doc([withoutFlag(group)]));
    expect(parsed).toMatchObject({ ok: true, rejected: [] });
    expect(parsed.ok && parsed.document.groups[0].recordPayments).toBe(false);
  });

  it.each([true, false])('el valor %s se guarda y se lee igual', (value) => {
    const group = makeGroup({
      members: ['Ana', 'Beto'],
      recordPayments: value,
    });
    const parsed = parseDocument(doc([JSON.parse(JSON.stringify(group))]));
    expect(parsed.ok && parsed.document.groups).toEqual([group]);
  });

  it('un valor que no es booleano aparta el grupo, no lo pierde', () => {
    const group = {
      ...makeGroup({ members: ['Ana', 'Beto'] }),
      recordPayments: 'sí',
    };
    const parsed = parseDocument(doc([group]));
    expect(parsed.ok && parsed.document.groups).toEqual([]);
    expect(parsed.ok && parsed.rejected).toHaveLength(1);
  });

  it('un grupo antiguo con pagos y sin el campo igual registra pagos', () => {
    const group = makeGroup({
      members: ['Ana', 'Beto'],
      payments: [{ from: 'Ana', to: 'Beto', amount: 500 }],
    });
    const parsed = parseDocument(doc([withoutFlag(group)]));
    const [loaded] = parsed.ok ? parsed.document.groups : [];
    expect(loaded.recordPayments).toBe(false);
    expect(isRecordingPayments(loaded)).toBe(true);
  });
});
