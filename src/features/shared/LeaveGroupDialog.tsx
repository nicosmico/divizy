import { useNavigate } from 'react-router';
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
import { buttonVariants } from '@/components/ui/button';
import type { Group } from '@/domain';
import { useLeaveShared } from '@/features/groups/data';

/** «Salir del grupo» (Leave group): replaces «Eliminar grupo» in a Shared group. */
export function LeaveGroupDialog({
  group,
  open,
  onOpenChange,
}: {
  group: Group;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { leave, isPending } = useLeaveShared(group.id);
  const navigate = useNavigate();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            ¿Salir de &quot;{group.name}&quot;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Se quita de este teléfono. El grupo sigue igual para los demás. Para
            volver a entrar necesitas uno de sus links.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            className={buttonVariants({ variant: 'destructive' })}
            onClick={async (event) => {
              event.preventDefault();
              const left = await leave(() => navigate('/', { replace: true }));
              if (left) toast.success('Saliste del grupo');
              else onOpenChange(false);
            }}
          >
            Salir del grupo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
