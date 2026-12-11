import { describe, expect, it } from 'vitest';

import { makeGroup } from '@/domain/test-utils/fixtures';
import { InMemorySharedBackend } from './in-memory-shared-group-gateway';
import { describeSharedGroupGatewayContract } from './shared-group-gateway.contract';

describeSharedGroupGatewayContract('InMemorySharedGroupGateway', () => {
  const backend = new InMemorySharedBackend();
  return {
    phone() {
      const gateway = backend.phone();
      return {
        gateway,
        async setOnline(online: boolean) {
          gateway.setOnline(online);
        },
      };
    },
  };
});

// Firestore runs transactions straight against the server, so the emulator
// cannot simulate this; a real phone without a connection gets `unavailable`.
describe('InMemorySharedGroupGateway sin conexión', () => {
  it('todo salvo agregar falla con unavailable', async () => {
    const phone = new InMemorySharedBackend().phone();
    const { ref } = await phone.create(makeGroup({ members: ['Ana'] }));
    phone.setOnline(false);
    for (const attempt of [
      phone.transact(ref.groupId, (g) => g),
      phone.join(ref.code),
      phone.getLinks(ref.groupId),
      phone.rotateLink(ref.groupId, 'view'),
      phone.leave(ref.groupId),
      phone.listChanges(ref.groupId),
      phone.create(makeGroup({ members: ['Ana'] })),
    ]) {
      await expect(attempt).rejects.toMatchObject({ code: 'unavailable' });
    }
  });
});
