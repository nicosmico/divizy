import { Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  ResponsiveDialog,
  ResponsiveDialogFooter,
} from '@/components/responsive-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatGroupSummary, type Group, type Snapshot } from '@/domain';
import {
  sharedLinkUrl,
  useCurrentShared,
  useSharedLinks,
} from '@/features/groups/data';
import {
  isSnapshotLinkSupported,
  useShareLink,
  type ShareLink,
} from '@/features/share';
import { track } from '@/lib/analytics';
import { formatDateTime } from '@/lib/dates';
import { sharedGroupsEnabled } from '@/lib/flags';
import { ChooseAccessShareButton } from './ChooseAccessShareButton';

const PRIVACY_NOTICE =
  'Incluye un link de solo lectura. Quien lo tenga verá los nombres, gastos y pagos del grupo.';

const SHARED_PRIVACY_NOTICE =
  'Incluye el link para ver. Quien lo tenga verá el grupo siempre al día, sin poder cambiarlo.';

/**
 * Shares the group summary with the Web Share API when the browser has it
 * ("Compartir resumen"); otherwise copies it ("Copiar resumen"). If the user
 * closes the share sheet nothing is shown (it is not an error). If copying or
 * sharing fails, shows the text so it can be copied by hand.
 *
 * The text ends with "Ver el detalle: <link>", a read-only link to a capture
 * of the group (ADR 0006). When `snapshot` is given (the screen is the view of
 * a capture) the summary says "Cuentas al <fecha>" and the link is that same
 * capture. In a Shared group (ADR 0015) the link is its link para ver.
 */
export function ShareSummaryButton({
  group,
  snapshot,
}: {
  group: Group;
  snapshot?: Snapshot | null;
}) {
  const sharedRef = useCurrentShared();
  // Whoever can edit (or owns the local group) chooses which link goes.
  const chooses =
    sharedGroupsEnabled() && !snapshot && sharedRef?.role !== 'view';
  return chooses ? (
    <ChooseAccessShareButton group={group} />
  ) : (
    <DirectShareSummaryButton group={group} snapshot={snapshot} />
  );
}

/** Without a choice: a capture, a viewer, or shared groups turned off. */
function DirectShareSummaryButton({
  group,
  snapshot,
}: {
  group: Group;
  snapshot?: Snapshot | null;
}) {
  const { link, build } = useShareLink(group, snapshot);
  const sharedRef = useCurrentShared();
  const { data: sharedLinks } = useSharedLinks(
    group.id,
    sharedRef?.role === 'edit'
  );
  const viewCode =
    sharedRef?.role === 'view' ? sharedRef.code : sharedLinks?.viewCode;
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  /** One summary shared or copied; with the link when this browser can make one. */
  function trackShared(hasLink: boolean) {
    track('summary_shared');
    if (hasLink) track('share_link_created');
  }

  async function copy(text: string, hasLink: boolean) {
    try {
      await navigator.clipboard.writeText(text);
      trackShared(hasLink);
      toast.success('Resumen copiado');
    } catch {
      setFallbackText(text);
    }
  }

  /** Uses the prepared link; builds it now if the click came first. */
  async function summaryText(): Promise<{ text: string; hasLink: boolean }> {
    if (sharedRef) {
      const url = viewCode ? sharedLinkUrl(viewCode) : undefined;
      return {
        text: formatGroupSummary(group, { link: url }),
        hasLink: false,
      };
    }
    const shareLink: ShareLink | null = link ?? (await build());
    const text = formatGroupSummary(group, {
      asOf: snapshot ? formatDateTime(snapshot.takenAt) : undefined,
      link: shareLink?.url,
    });
    return { text, hasLink: shareLink !== null };
  }

  async function share() {
    const { text, hasLink } = await summaryText();
    try {
      await navigator.share({ title: `Resumen de ${group.name}`, text });
      trackShared(hasLink);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copy(text, hasLink);
    }
  }

  const Icon = canShare ? Share2 : Copy;

  return (
    <>
      <div className='grid gap-1.5'>
        <Button
          variant='outline'
          onClick={() =>
            void (canShare
              ? share()
              : summaryText().then((s) => copy(s.text, s.hasLink)))
          }
        >
          <Icon /> {canShare ? 'Compartir resumen' : 'Copiar resumen'}
        </Button>
        {sharedRef ? (
          <p className='text-sm text-muted-foreground'>
            {SHARED_PRIVACY_NOTICE}
          </p>
        ) : (
          isSnapshotLinkSupported() && (
            <p className='text-sm text-muted-foreground'>{PRIVACY_NOTICE}</p>
          )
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
