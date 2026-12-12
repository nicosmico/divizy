import { Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatGroupSummary, type Group } from '@/domain';
import { sharedLinkUrl, useCurrentShared } from '@/features/groups/data';
import { track } from '@/lib/analytics';
import { sharedGroupsEnabled } from '@/lib/flags';
import { ChooseAccessShareButton } from './ChooseAccessShareButton';

const SHARED_PRIVACY_NOTICE =
  'Incluye el link para ver. Quien lo tenga verá el grupo siempre al día, sin poder cambiarlo.';

/**
 * «Compartir resumen» (Web Share) or «Copiar resumen». Whoever can edit
 * chooses what the link will let people do (`ChooseAccessShareButton`). Whoever
 * opened the group with the link para ver shares that same link. With shared
 * groups turned off the summary goes without a link: the old capture links
 * are gone (decision 246).
 */
export function ShareSummaryButton({ group }: { group: Group }) {
  const sharedRef = useCurrentShared();
  const chooses = sharedGroupsEnabled() && sharedRef?.role !== 'view';
  return chooses ? (
    <ChooseAccessShareButton group={group} />
  ) : (
    <DirectShareSummaryButton group={group} />
  );
}

/** Without a choice: a viewer, or shared groups turned off. */
function DirectShareSummaryButton({ group }: { group: Group }) {
  const sharedRef = useCurrentShared();
  const viewCode = sharedRef?.role === 'view' ? sharedRef.code : undefined;
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const text = formatGroupSummary(group, {
    link: viewCode ? sharedLinkUrl(viewCode) : undefined,
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      track('summary_shared');
      toast.success('Resumen copiado');
    } catch {
      setFallbackText(text);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Resumen de ${group.name}`, text });
      track('summary_shared');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copy();
    }
  }

  const Icon = canShare ? Share2 : Copy;

  return (
    <>
      <div className='grid gap-1.5'>
        <Button
          variant='outline'
          onClick={() => void (canShare ? share() : copy())}
        >
          <Icon /> {canShare ? 'Compartir resumen' : 'Copiar resumen'}
        </Button>
        {viewCode && (
          <p className='text-sm text-muted-foreground'>
            {SHARED_PRIVACY_NOTICE}
          </p>
        )}
      </div>
      {fallbackText !== null && (
        <ResponsiveDialog
          open
          onOpenChange={(open) => !open && setFallbackText(null)}
          title='Copia el resumen'
          description='No pudimos copiarlo automáticamente. Selecciona el texto y cópialo.'
        >
          <div className='grid grid-cols-[minmax(0,1fr)] gap-3'>
            <Textarea
              readOnly
              aria-label='Resumen del grupo'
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
