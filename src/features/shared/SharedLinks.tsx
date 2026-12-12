import type { SharedGroupLinks } from '@/data/shared';
import { sharedLinkUrl } from '@/features/groups/data';
import type { GroupId } from '@/domain';
import { RotateLinkButton } from './RotateLinkButton';
import { ShareLinkButton } from './ShareLinkButton';

/** The two links of a Shared group, each with its share button. */
export function SharedLinks({
  groupName,
  links,
  rotateFor,
}: {
  groupName: string;
  links: SharedGroupLinks | undefined;
  /** Shows «Cambiar link» under each one, for this group. */
  rotateFor?: GroupId;
}) {
  return (
    <div className='grid gap-4'>
      <div className='grid gap-1.5'>
        <ShareLinkButton
          what='link para editar'
          title={`Edita ${groupName} en Divizy`}
          url={links && sharedLinkUrl(links.editCode)}
        />
        <p className='text-sm text-muted-foreground'>
          Quien lo abra podrá ver y editar los nombres, gastos y pagos.
        </p>
        {rotateFor && <RotateLinkButton groupId={rotateFor} role='edit' />}
      </div>
      <div className='grid gap-1.5'>
        <ShareLinkButton
          what='link para ver'
          title={`Mira ${groupName} en Divizy`}
          url={links && sharedLinkUrl(links.viewCode)}
        />
        <p className='text-sm text-muted-foreground'>
          Quien lo abra verá el grupo siempre al día, sin poder cambiarlo.
        </p>
        {rotateFor && <RotateLinkButton groupId={rotateFor} role='view' />}
      </div>
    </div>
  );
}
