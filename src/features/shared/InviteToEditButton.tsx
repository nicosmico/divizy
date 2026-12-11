import { UserPlus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { Group } from '@/domain';
import { useCurrentShared } from '@/features/groups/data';
import { sharedGroupsEnabled } from '@/lib/flags';
import { InviteToEditDialog } from './InviteToEditDialog';

/** «Invitar a editar» next to «Compartir resumen»; only in a local group. */
export function InviteToEditButton({ group }: { group: Group }) {
  const shared = useCurrentShared();
  const [open, setOpen] = useState(false);
  if ((shared || !sharedGroupsEnabled()) && !open) return null;
  return (
    <>
      <Button variant='outline' onClick={() => setOpen(true)}>
        <UserPlus /> Invitar a editar
      </Button>
      <InviteToEditDialog group={group} open={open} onOpenChange={setOpen} />
    </>
  );
}
