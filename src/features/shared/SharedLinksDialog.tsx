import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import type { Group } from '@/domain';
import { useSharedLinks } from '@/features/groups/data';
import { SharedLinks } from './SharedLinks';

/** «Compartir links» of a Shared group this phone edits. */
export function SharedLinksDialog({
  group,
  open,
  onOpenChange,
}: {
  group: Group;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: links, isError } = useSharedLinks(group.id, open);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Links del grupo'
      description={
        isError
          ? 'Necesitas conexión para ver los links.'
          : 'Manda estos links por WhatsApp o donde quieras.'
      }
    >
      <div className='grid grid-cols-[minmax(0,1fr)] gap-4'>
        <SharedLinks
          groupName={group.name}
          links={links}
          rotateFor={links ? group.id : undefined}
        />
        <ResponsiveDialogFooter>
          <Button onClick={() => onOpenChange(false)}>Listo</Button>
        </ResponsiveDialogFooter>
      </div>
    </ResponsiveDialog>
  );
}
