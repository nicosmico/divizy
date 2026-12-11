import { describe, expect, it } from 'vitest';

import { InMemorySharedGroupRefRepository } from './in-memory-shared-group-ref-repository';
import {
  LocalStorageSharedGroupRefRepository,
  SHARED_REFS_STORAGE_KEY,
} from './local-storage-shared-group-ref-repository';
import { describeSharedGroupRefRepositoryContract } from './shared-group-ref-repository.contract';

describeSharedGroupRefRepositoryContract(
  'InMemorySharedGroupRefRepository',
  () => new InMemorySharedGroupRefRepository()
);

describeSharedGroupRefRepositoryContract(
  'LocalStorageSharedGroupRefRepository',
  () => {
    window.localStorage.clear();
    return new LocalStorageSharedGroupRefRepository();
  }
);

describe('LocalStorageSharedGroupRefRepository', () => {
  it('usa su propia clave', async () => {
    window.localStorage.clear();
    await new LocalStorageSharedGroupRefRepository().set({
      groupId: 'g',
      code: 'EditCode_0000001',
      role: 'edit',
    });
    expect(
      JSON.parse(window.localStorage.getItem(SHARED_REFS_STORAGE_KEY)!)
    ).toEqual({
      version: 1,
      refs: [{ groupId: 'g', code: 'EditCode_0000001', role: 'edit' }],
    });
  });

  it.each([
    ['texto que no es JSON', '{nope'],
    ['otra versión', JSON.stringify({ version: 2, refs: [] })],
  ])('con %s empieza vacío', async (_, text) => {
    window.localStorage.setItem(SHARED_REFS_STORAGE_KEY, text);
    expect(await new LocalStorageSharedGroupRefRepository().list()).toEqual([]);
  });

  it('salta las referencias que no se pueden leer y conserva el resto', async () => {
    window.localStorage.setItem(
      SHARED_REFS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        refs: [
          { groupId: 'g1', code: 'corto', role: 'edit' },
          { groupId: 'g2', code: 'ViewCode-0000001', role: 'view' },
          { groupId: 'g3', code: 'ViewCode-0000002', role: 'admin' },
        ],
      })
    );
    expect(await new LocalStorageSharedGroupRefRepository().list()).toEqual([
      { groupId: 'g2', code: 'ViewCode-0000001', role: 'view' },
    ]);
  });
});
