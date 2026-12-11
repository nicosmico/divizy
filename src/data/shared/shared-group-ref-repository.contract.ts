import { describe, expect, it } from 'vitest';

import type { SharedGroupRef } from './shared-group-gateway';
import type { SharedGroupRefRepository } from './shared-group-ref-repository';

const a: SharedGroupRef = {
  groupId: 'ga',
  code: 'EditCode_0000001',
  role: 'edit',
};
const b: SharedGroupRef = {
  groupId: 'gb',
  code: 'ViewCode-0000001',
  role: 'view',
};

/** Behaviour every `SharedGroupRefRepository` must have. */
export function describeSharedGroupRefRepositoryContract(
  name: string,
  factory: () => SharedGroupRefRepository | Promise<SharedGroupRefRepository>
) {
  describe(`contrato de SharedGroupRefRepository: ${name}`, () => {
    it('empieza vacío', async () => {
      const repo = await factory();
      expect(await repo.list()).toEqual([]);
      expect(await repo.get('ga')).toBeNull();
    });

    it('guarda y lista en el orden en que se agregaron', async () => {
      const repo = await factory();
      await repo.set(b);
      await repo.set(a);
      expect(await repo.list()).toEqual([b, a]);
      expect(await repo.get('ga')).toEqual(a);
    });

    it('guardar el mismo grupo reemplaza su referencia sin moverla', async () => {
      const repo = await factory();
      await repo.set(a);
      await repo.set(b);
      const upgraded = {
        ...b,
        code: 'EditCode_0000002',
        role: 'edit',
      } as const;
      await repo.set(upgraded);
      expect(await repo.list()).toEqual([a, upgraded]);
    });

    it('quitar olvida solo ese grupo, y quitar uno inexistente no falla', async () => {
      const repo = await factory();
      await repo.set(a);
      await repo.set(b);
      await repo.remove('ga');
      await expect(repo.remove('nada')).resolves.toBeUndefined();
      expect(await repo.list()).toEqual([b]);
    });

    it('no comparte referencias', async () => {
      const repo = await factory();
      const ref = { ...a };
      await repo.set(ref);
      ref.role = 'view';
      const read = (await repo.get('ga'))!;
      read.code = 'otro';
      expect(await repo.get('ga')).toEqual(a);
    });
  });
}
