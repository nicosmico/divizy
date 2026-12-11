import { Copy, Share2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';

interface ShareLinkButtonProps {
  /** e.g. «link para editar». */
  what: string;
  url: string | undefined;
  /** Title of the share sheet. */
  title: string;
}

/** «Compartir <what>» with Web Share, or «Copiar <what>» to the clipboard. */
export function ShareLinkButton({ what, url, title }: ShareLinkButtonProps) {
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link copiado');
    } catch {
      toast.error(`No pudimos copiarlo. Este es el link: ${link}`);
    }
  }

  async function share(link: string) {
    try {
      await navigator.share({ title, url: link });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copy(link);
    }
  }

  const Icon = canShare ? Share2 : Copy;
  return (
    <Button
      variant='outline'
      disabled={!url}
      onClick={() => url && void (canShare ? share(url) : copy(url))}
    >
      <Icon /> {canShare ? `Compartir ${what}` : `Copiar ${what}`}
    </Button>
  );
}
