import { Copy, Link, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { formatGroupSummary, type Group } from '@/domain';
import {
  CONVERT_FAILED_MESSAGE,
  sharedLinkUrl,
  useConvertToShared,
  useCurrentShared,
  useSharedLinks,
} from '@/features/groups/data';
import { track } from '@/lib/analytics';

type Access = 'view' | 'edit';

export const ACCESS_QUESTION = '¿Qué podrán hacer con el link?';

function accessHint(access: Access, shared: boolean): string {
  const what =
    access === 'view'
      ? 'Verán el grupo siempre al día, sin poder cambiarlo.'
      : 'Podrán agregar y cambiar gastos y pagos.';
  return shared ? what : `${what} El grupo se guardará en internet.`;
}

/**
 * «Compartir resumen» for whoever can edit (a local group or a Shared group
 * with the link para editar): first asks what the link will let people do.
 * Solo ver: the link para ver; Ver y editar: the link para editar. A local
 * group is uploaded first («Subir grupo», a separate tap so the share sheet
 * still opens from a tap). The summary or just the link can be shared.
 */
export function ChooseAccessShareButton({ group }: { group: Group }) {
  const sharedRef = useCurrentShared();
  const shared = Boolean(sharedRef);
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState<Access>('view');
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const { data: sharedLinks } = useSharedLinks(
    group.id,
    open && sharedRef?.role === 'edit'
  );
  const { convert, isPending: uploading } = useConvertToShared();
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Every link is a Shared group's link (decision 246): a local group goes up first.
  const needsUpload = !shared;
  const sharedUrl = sharedLinks
    ? sharedLinkUrl(
        access === 'edit' ? sharedLinks.editCode : sharedLinks.viewCode
      )
    : undefined;
  const ready = sharedUrl !== undefined;

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
      return true;
    } catch {
      setFallbackText(text);
      return false;
    }
  }

  async function shareSummary() {
    const text = formatGroupSummary(group, { link: sharedUrl, access });
    if (canShare) {
      try {
        await navigator.share({ title: `Resumen de ${group.name}`, text });
        track('summary_shared');
        setOpen(false);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }
    if (await copy(text, 'Resumen copiado')) {
      track('summary_shared');
      setOpen(false);
    }
  }

  async function copyLink() {
    if (sharedUrl && (await copy(sharedUrl, 'Link copiado'))) setOpen(false);
  }

  async function upload() {
    if (!(await convert(group.id))) toast.error(CONVERT_FAILED_MESSAGE);
  }

  const Icon = canShare ? Share2 : Copy;
  const label = canShare ? 'Compartir resumen' : 'Copiar resumen';

  return (
    <>
      <Button
        variant='outline'
        onClick={() => {
          setAccess('view');
          setOpen(true);
        }}
      >
        <Icon /> {label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title='Compartir resumen'
        description='El resumen lleva los saldos y un link al grupo.'
      >
        <div className='grid grid-cols-[minmax(0,1fr)] gap-4'>
          <div className='grid gap-2'>
            <p aria-hidden className='text-sm font-medium'>
              {ACCESS_QUESTION}
            </p>
            <SegmentedControl
              label={ACCESS_QUESTION}
              value={access}
              onValueChange={setAccess}
              options={[
                { value: 'view', label: 'Solo ver' },
                { value: 'edit', label: 'Ver y editar' },
              ]}
            />
            <p aria-live='polite' className='text-sm text-muted-foreground'>
              {accessHint(access, shared)}
            </p>
          </div>
          <ResponsiveDialogFooter className='grid grid-cols-2 md:flex'>
            {needsUpload ? (
              <Button
                className='col-span-2'
                disabled={uploading}
                onClick={() => void upload()}
              >
                {uploading ? 'Subiendo…' : 'Subir grupo'}
              </Button>
            ) : (
              <>
                <Button
                  variant='outline'
                  disabled={!ready}
                  onClick={() => void copyLink()}
                >
                  <Link /> Copiar link
                </Button>
                <Button disabled={!ready} onClick={() => void shareSummary()}>
                  <Icon /> {label}
                </Button>
              </>
            )}
          </ResponsiveDialogFooter>
        </div>
      </ResponsiveDialog>
      {fallbackText !== null && (
        <ResponsiveDialog
          open
          onOpenChange={(isOpen) => !isOpen && setFallbackText(null)}
          title='Cópialo a mano'
          description='No pudimos copiarlo automáticamente. Selecciona el texto y cópialo.'
        >
          <div className='grid grid-cols-[minmax(0,1fr)] gap-3'>
            <Textarea
              readOnly
              aria-label='Texto para compartir'
              value={fallbackText}
              rows={10}
              onFocus={(event) => event.currentTarget.select()}
            />
            <ResponsiveDialogFooter>
              <Button onClick={() => setFallbackText(null)}>Cerrar</Button>
            </ResponsiveDialogFooter>
          </div>
        </ResponsiveDialog>
      )}
    </>
  );
}
