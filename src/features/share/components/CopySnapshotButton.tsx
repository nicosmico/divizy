import { Copy } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import type { Snapshot } from '@/domain';
import { useCopySnapshot } from '../data/copy-snapshot';

/**
 * "Hacer una copia editable" in the view of a snapshot, saved or not (ADR
 * 0013). It asks first, because the copy is a separate group: nothing flows
 * between it and the snapshot in either direction.
 */
const SNAPSHOT_COPY_NOTICE =
  'Se crea un grupo nuevo en tu teléfono con los gastos y pagos de esta captura. Es una copia aparte: lo que cambies no le llega a quien te compartió el link, y lo que cambie esa persona no aparece en tu copia.';

export function CopySnapshotButton({
  snapshot,
  description = SNAPSHOT_COPY_NOTICE,
}: {
  snapshot: Snapshot;
  /** What the confirmation explains (the default speaks of a capture). */
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  const { copy, isPending } = useCopySnapshot();
  const navigate = useNavigate();

  async function confirm() {
    const group = await copy(snapshot);
    if (!group) return;
    setOpen(false);
    navigate(`/groups/${group.id}/expenses`);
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
