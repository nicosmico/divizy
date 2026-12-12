import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import type { SharedRole } from '@/data/shared';
import type { GroupId } from '@/domain';
import { useNeedsConnection, useRotateLink } from '@/features/groups/data';

const WHAT: Record<SharedRole, string> = {
  edit: 'link para editar',
  view: 'link para ver',
};

/** «Cambiar link para editar / para ver», with its confirmation. */
export function RotateLinkButton({
  groupId,
  role,
}: {
  groupId: GroupId;
  role: SharedRole;
}) {
  const [confirming, setConfirming] = useState(false);
  const { rotate, isPending } = useRotateLink(groupId);
  const offline = useNeedsConnection();
  const what = WHAT[role];
  return (
    <>
      <Button
        variant='ghost'
        size='sm'
        className='justify-self-start'
        disabled={offline}
        onClick={() => setConfirming(true)}
      >
        <RefreshCw /> Cambiar {what}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar el {what}?</AlertDialogTitle>
            <AlertDialogDescription>
              El {what} de ahora deja de servir para entrar. Quienes ya están en
              el grupo siguen igual. Después manda el link nuevo a quien
              quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={async (event) => {
                event.preventDefault();
                if (await rotate(role)) toast.success(`Cambiaste el ${what}`);
                setConfirming(false);
              }}
            >
              Cambiar link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
