import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import type { Group } from '@/domain';
import { useCopySnapshot } from './copy-editable';

/**
 * «Hacer una copia editable» (ADR 0013): a Shared group opened with its link
 * para ver, or a damaged one, becomes a new group of your own. It asks first,
 * because the copy is a separate group: nothing flows between them.
 */
export function CopyEditableButton({
  group,
  description,
}: {
  group: Group;
  /** What the confirmation explains. */
  description: string;
}) {
  const [open, setOpen] = useState(false);
  const { copy, isPending } = useCopySnapshot();
  const navigate = useNavigate();

  async function confirm() {
    const copied = await copy(group);
    if (!copied) return;
    setOpen(false);
    navigate(`/groups/${copied.id}/expenses`);
    toast.success('Copia creada. Los cambios que hagas aquí son solo tuyos.');
  }

  return (
    <>
      <Button variant='outline' onClick={() => setOpen(true)}>
        <Copy aria-hidden='true' /> Hacer una copia editable
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title='¿Hacer una copia editable?'
        description={description}
      >
        <ResponsiveDialogFooter>
          <Button
            type='button'
            variant='outline'
            onClick={() => setOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            type='button'
            disabled={isPending}
            onClick={() => void confirm()}
          >
            Hacer copia
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialog>
    </>
  );
}
