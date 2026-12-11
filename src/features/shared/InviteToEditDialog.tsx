import { useState } from 'react';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import type { SharedGroupLinks } from '@/data/shared';
import type { Group } from '@/domain';
import { useConvertToShared } from '@/features/groups/data';
import { SharedLinks } from './SharedLinks';

export const INVITE_TO_EDIT_NOTICE =
  'Las personas con el link podrán ver y editar los nombres, gastos y pagos. El grupo se guardará en internet.';

export const CONVERT_FAILED_MESSAGE =
  'No pudimos subir el grupo. Revisa tu conexión e inténtalo de nuevo. Tu grupo no cambió.';

/**
 * «Invitar a editar» (story 1 of the Phase 5 spec): confirms, uploads the
 * local group as a Shared group and then offers its two links.
 */
export function InviteToEditDialog({
  group,
  open,
  onOpenChange,
  onShared,
}: {
  group: Group;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Called instead of showing the links here (the caller shows its own links
   * dialog, e.g. the group menu's «Compartir links»).
   */
  onShared?: () => void;
}) {
  const { convert, isPending } = useConvertToShared();
  const [links, setLinks] = useState<SharedGroupLinks | null>(null);

  async function confirm() {
    const created = await convert(group.id);
    if (!created) {
      toast.error(CONVERT_FAILED_MESSAGE);
    } else if (onShared) {
      onOpenChange(false);
      onShared();
    } else {
      setLinks(created);
    }
  }

  if (links) {
    return (
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title='Grupo compartido'
        description='Manda estos links por WhatsApp o donde quieras.'
      >
        <div className='grid grid-cols-[minmax(0,1fr)] gap-4'>
          <SharedLinks groupName={group.name} links={links} />
          <ResponsiveDialogFooter>
            <Button onClick={() => onOpenChange(false)}>Listo</Button>
          </ResponsiveDialogFooter>
        </div>
      </ResponsiveDialog>
    );
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Invitar a editar'
      description={INVITE_TO_EDIT_NOTICE}
    >
      <ResponsiveDialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          Cancelar
        </Button>
        <Button disabled={isPending} onClick={() => void confirm()}>
          {isPending ? 'Subiendo…' : 'Invitar a editar'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  );
}
