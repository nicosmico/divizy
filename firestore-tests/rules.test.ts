/**
 * Firestore security rules (firestore.rules), against the emulator:
 * `npm run test:rules`. Follows the access trace of ADR 0015 step by step:
 * Ana creates a shared group, Beto enters with the edit link, Caro with the
 * read-only link, and Mallory tries to get in without the right code.
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const GROUP = 'group-1';
const EDIT_CODE = 'EditCode_0000001';
const VIEW_CODE = 'ViewCode-0000001';
const NEW_EDIT_CODE = 'EditCode_0000002';

const now = Timestamp.fromMillis(Date.UTC(2026, 11, 11));
const inAYear = Timestamp.fromMillis(Date.UTC(2027, 11, 11));
const later = Timestamp.fromMillis(Date.UTC(2026, 11, 12));

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-divizy',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

function db(uid: string): Firestore {
  return env.authenticatedContext(uid).firestore() as unknown as Firestore;
}

function anonymous(): Firestore {
  return env.unauthenticatedContext().firestore() as unknown as Firestore;
}

function groupData(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    name: 'Viaje al sur',
    currency: 'CLP',
    recordPayments: true,
    members: [{ id: 'm1', name: 'Ana' }],
    expenses: {},
    payments: {},
    createdAt: now,
    updatedAt: now,
    expireAt: inAYear,
    ...overrides,
  };
}

function invite(role: 'edit' | 'view', groupId = GROUP) {
  return { groupId, role, createdAt: now, expireAt: inAYear };
}

function member(code: string, role: 'edit' | 'view') {
  return { code, role, createdAt: now, expireAt: inAYear };
}

/** Ana's batch: group, her edit member doc, both invites and the codes. */
function createGroupBatch(
  firestore: Firestore,
  uid: string,
  opts: { groupId?: string; memberRole?: 'edit' | 'view'; group?: object } = {}
) {
  const g = opts.groupId ?? GROUP;
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'groups', g), opts.group ?? groupData());
  batch.set(
    doc(firestore, 'groups', g, 'members', uid),
    member(EDIT_CODE, opts.memberRole ?? 'edit')
  );
  batch.set(doc(firestore, 'invites', EDIT_CODE), invite('edit', g));
  batch.set(doc(firestore, 'invites', VIEW_CODE), invite('view', g));
  batch.set(doc(firestore, 'groups', g, 'private', 'links'), {
    editCode: EDIT_CODE,
    viewCode: VIEW_CODE,
  });
  return batch;
}

/** The state after steps 1, 7 and 9: Ana and Beto edit, Caro views. */
async function seedGroup() {
  await env.withSecurityRulesDisabled(async (ctx: RulesTestContext) => {
    const f = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(f, 'groups', GROUP), groupData());
    await setDoc(doc(f, 'groups', GROUP, 'private', 'links'), {
      editCode: EDIT_CODE,
      viewCode: VIEW_CODE,
    });
    await setDoc(doc(f, 'invites', EDIT_CODE), invite('edit'));
    await setDoc(doc(f, 'invites', VIEW_CODE), invite('view'));
    await setDoc(
      doc(f, 'groups', GROUP, 'members', 'ana'),
      member(EDIT_CODE, 'edit')
    );
    await setDoc(
      doc(f, 'groups', GROUP, 'members', 'beto'),
      member(EDIT_CODE, 'edit')
    );
    await setDoc(
      doc(f, 'groups', GROUP, 'members', 'caro'),
      member(VIEW_CODE, 'view')
    );
  });
}

const expense = {
  id: 'e1',
  description: 'Pan',
  amount: 3000,
  paidBy: 'm1',
  createdAt: '2026-12-11T00:00:00.000Z',
};

describe('ADR 0015 access trace', () => {
  it('1. Ana creates the group in one batch with her edit member doc, both invites and the codes', async () => {
    await assertSucceeds(createGroupBatch(db('ana'), 'ana').commit());
  });

  it('2. Ana reads the group and the codes of both links', async () => {
    await createGroupBatch(db('ana'), 'ana').commit();
    await assertSucceeds(getDoc(doc(db('ana'), 'groups', GROUP)));
    await assertSucceeds(
      getDoc(doc(db('ana'), 'groups', GROUP, 'private', 'links'))
    );
  });

  it('3. Beto opens the edit link: he gets the invite by its exact code', async () => {
    await seedGroup();
    const snap = await assertSucceeds(
      getDoc(doc(db('beto-2'), 'invites', EDIT_CODE))
    );
    expect(snap.data()).toMatchObject({ groupId: GROUP, role: 'edit' });
  });

  it('4. Without a session nobody gets an invite', async () => {
    await seedGroup();
    await assertFails(getDoc(doc(anonymous(), 'invites', EDIT_CODE)));
  });

  it('5. Nobody lists the invites', async () => {
    await seedGroup();
    await assertFails(getDocs(collection(db('ana'), 'invites')));
  });

  it('6. Before entering, Beto cannot read the group', async () => {
    await seedGroup();
    await assertFails(getDoc(doc(db('beto-2'), 'groups', GROUP)));
  });

  it('7. Beto enters: creates his member doc with the edit code and role edit', async () => {
    await seedGroup();
    await assertSucceeds(
      setDoc(
        doc(db('beto-2'), 'groups', GROUP, 'members', 'beto-2'),
        member(EDIT_CODE, 'edit')
      )
    );
    await assertSucceeds(getDoc(doc(db('beto-2'), 'groups', GROUP)));
  });

  it('8. Beto, who edits, adds an expense', async () => {
    await seedGroup();
    await assertSucceeds(
      updateDoc(doc(db('beto'), 'groups', GROUP), {
        'expenses.e1': expense,
        updatedAt: later,
      })
    );
  });

  it('9. Caro enters with the read-only link: role view', async () => {
    await seedGroup();
    await assertSucceeds(
      setDoc(
        doc(db('caro-2'), 'groups', GROUP, 'members', 'caro-2'),
        member(VIEW_CODE, 'view')
      )
    );
  });

  it('10. Caro reads the group', async () => {
    await seedGroup();
    await assertSucceeds(getDoc(doc(db('caro'), 'groups', GROUP)));
  });

  it('11. Caro cannot write an expense', async () => {
    await seedGroup();
    await assertFails(
      updateDoc(doc(db('caro'), 'groups', GROUP), {
        'expenses.e1': expense,
        updatedAt: later,
      })
    );
  });

  it('12. With the view code, a member doc with role edit is denied', async () => {
    await seedGroup();
    await assertFails(
      setDoc(
        doc(db('caro-2'), 'groups', GROUP, 'members', 'caro-2'),
        member(VIEW_CODE, 'edit')
      )
    );
  });

  it("13. Nobody creates a member doc for someone else's uid", async () => {
    await seedGroup();
    await assertFails(
      setDoc(
        doc(db('caro'), 'groups', GROUP, 'members', 'someone-else'),
        member(EDIT_CODE, 'edit')
      )
    );
  });

  it("14. Caro cannot read Beto's member doc (nor the code he entered with)", async () => {
    await seedGroup();
    await assertFails(
      getDoc(doc(db('caro'), 'groups', GROUP, 'members', 'beto'))
    );
    await assertFails(
      getDocs(collection(db('caro'), 'groups', GROUP, 'members'))
    );
    await assertSucceeds(
      getDoc(doc(db('caro'), 'groups', GROUP, 'members', 'caro'))
    );
  });

  it('15. Caro cannot read the codes of the links', async () => {
    await seedGroup();
    await assertFails(
      getDoc(doc(db('caro'), 'groups', GROUP, 'private', 'links'))
    );
  });

  it('16. Caro cannot change her role to edit', async () => {
    await seedGroup();
    await assertFails(
      updateDoc(doc(db('caro'), 'groups', GROUP, 'members', 'caro'), {
        role: 'edit',
      })
    );
  });

  it('17. Caro renews expireAt of her member doc and of the group', async () => {
    await seedGroup();
    await assertSucceeds(
      updateDoc(doc(db('caro'), 'groups', GROUP, 'members', 'caro'), {
        expireAt: later,
      })
    );
    await assertSucceeds(
      updateDoc(doc(db('caro'), 'groups', GROUP), { expireAt: later })
    );
  });

  it('18. Beto changes the edit link: the old code no longer lets anyone in, and those inside stay', async () => {
    await seedGroup();
    const f = db('beto');
    const batch = writeBatch(f);
    batch.delete(doc(f, 'invites', EDIT_CODE));
    batch.set(doc(f, 'invites', NEW_EDIT_CODE), invite('edit'));
    batch.update(doc(f, 'groups', GROUP, 'private', 'links'), {
      editCode: NEW_EDIT_CODE,
    });
    await assertSucceeds(batch.commit());

    await assertFails(
      setDoc(
        doc(db('dani'), 'groups', GROUP, 'members', 'dani'),
        member(EDIT_CODE, 'edit')
      )
    );
    await assertSucceeds(
      setDoc(
        doc(db('dani'), 'groups', GROUP, 'members', 'dani'),
        member(NEW_EDIT_CODE, 'edit')
      )
    );
    await assertSucceeds(
      updateDoc(doc(db('ana'), 'groups', GROUP), { updatedAt: later })
    );
  });
});

describe('Read-only access', () => {
  it('a viewer renews expireAt but changes nothing else with it', async () => {
    await seedGroup();
    await assertFails(
      updateDoc(doc(db('caro'), 'groups', GROUP), {
        expireAt: later,
        name: 'Otro nombre',
      })
    );
  });

  it('a viewer cannot create an invite nor change the links', async () => {
    await seedGroup();
    await assertFails(
      setDoc(doc(db('caro'), 'invites', NEW_EDIT_CODE), invite('edit'))
    );
    const f = db('caro');
    const batch = writeBatch(f);
    batch.set(doc(f, 'invites', NEW_EDIT_CODE), invite('edit'));
    batch.update(doc(f, 'groups', GROUP, 'private', 'links'), {
      editCode: NEW_EDIT_CODE,
    });
    await assertFails(batch.commit());
  });

  it('a viewer leaves and re-enters with the edit link to edit', async () => {
    await seedGroup();
    await assertSucceeds(
      deleteDoc(doc(db('caro'), 'groups', GROUP, 'members', 'caro'))
    );
    await assertSucceeds(
      setDoc(
        doc(db('caro'), 'groups', GROUP, 'members', 'caro'),
        member(EDIT_CODE, 'edit')
      )
    );
  });

  it("nobody deletes someone else's member doc", async () => {
    await seedGroup();
    await assertFails(
      deleteDoc(doc(db('ana'), 'groups', GROUP, 'members', 'caro'))
    );
  });
});

describe('Attacks', () => {
  it('forging an edit invite and a member doc for an existing group in one batch is denied', async () => {
    await seedGroup();
    const f = db('mallory');
    const batch = writeBatch(f);
    batch.set(doc(f, 'invites', 'ForgedCode000001'), invite('edit'));
    batch.set(
      doc(f, 'groups', GROUP, 'members', 'mallory'),
      member('ForgedCode000001', 'edit')
    );
    await assertFails(batch.commit());
  });

  it('an invite of another group does not open this one', async () => {
    await seedGroup();
    await env.withSecurityRulesDisabled(async (ctx: RulesTestContext) => {
      const f = ctx.firestore() as unknown as Firestore;
      await setDoc(
        doc(f, 'invites', 'OtherGroupCode01'),
        invite('edit', 'group-2')
      );
    });
    await assertFails(
      setDoc(
        doc(db('mallory'), 'groups', GROUP, 'members', 'mallory'),
        member('OtherGroupCode01', 'edit')
      )
    );
  });

  it('nobody deletes a group from a phone', async () => {
    await seedGroup();
    await assertFails(deleteDoc(doc(db('ana'), 'groups', GROUP)));
  });

  it('creating a group whose creator is a viewer is denied', async () => {
    await assertFails(
      createGroupBatch(db('ana'), 'ana', { memberRole: 'view' }).commit()
    );
  });

  it('a group without its links is denied', async () => {
    const f = db('ana');
    const batch = writeBatch(f);
    batch.set(doc(f, 'groups', GROUP), groupData());
    batch.set(
      doc(f, 'groups', GROUP, 'members', 'ana'),
      member(EDIT_CODE, 'edit')
    );
    batch.set(doc(f, 'invites', EDIT_CODE), invite('edit'));
    await assertFails(batch.commit());
  });

  it('an editor cannot change schemaVersion nor createdAt', async () => {
    await seedGroup();
    await assertFails(
      updateDoc(doc(db('ana'), 'groups', GROUP), { schemaVersion: 2 })
    );
    await assertFails(
      updateDoc(doc(db('ana'), 'groups', GROUP), { createdAt: later })
    );
  });

  it('invites are never updated', async () => {
    await seedGroup();
    await assertFails(
      updateDoc(doc(db('ana'), 'invites', VIEW_CODE), { role: 'edit' })
    );
  });
});

describe('Types and sizes', () => {
  it.each([
    ['a name over 80 characters', { name: 'x'.repeat(81) }],
    ['an empty name', { name: '' }],
    ['a non-boolean recordPayments', { recordPayments: 'yes' }],
    [
      'more than 50 members',
      {
        members: Array.from({ length: 51 }, (_, i) => ({
          id: `m${i}`,
          name: 'X',
        })),
      },
    ],
    ['an unknown field', { owner: 'ana' }],
    ['another schemaVersion', { schemaVersion: 2 }],
  ])('a group with %s is denied', async (_, overrides) => {
    await assertFails(
      createGroupBatch(db('ana'), 'ana', {
        group: groupData(overrides),
      }).commit()
    );
  });

  it('a link code that is not 16 base64url characters is denied', async () => {
    await seedGroup();
    await assertFails(
      setDoc(doc(db('ana'), 'invites', 'short'), invite('edit'))
    );
  });
});

describe('History of changes', () => {
  const change = {
    at: now,
    viewerMemberId: 'm1',
    kind: 'expense.added',
    summary: 'Ana agregó Pan',
    expireAt: inAYear,
  };

  it('an editor appends a change and members read them', async () => {
    await seedGroup();
    await assertSucceeds(
      setDoc(doc(db('ana'), 'groups', GROUP, 'changes', 'c1'), change)
    );
    await assertSucceeds(
      getDocs(collection(db('caro'), 'groups', GROUP, 'changes'))
    );
    await assertFails(
      getDocs(collection(db('mallory'), 'groups', GROUP, 'changes'))
    );
  });

  it('a viewer cannot append a change', async () => {
    await seedGroup();
    await assertFails(
      setDoc(doc(db('caro'), 'groups', GROUP, 'changes', 'c1'), change)
    );
  });

  it('changes are never updated nor deleted', async () => {
    await seedGroup();
    await setDoc(doc(db('ana'), 'groups', GROUP, 'changes', 'c1'), change);
    await assertFails(
      updateDoc(doc(db('ana'), 'groups', GROUP, 'changes', 'c1'), {
        summary: 'otro',
      })
    );
    await assertFails(
      deleteDoc(doc(db('ana'), 'groups', GROUP, 'changes', 'c1'))
    );
  });
});
