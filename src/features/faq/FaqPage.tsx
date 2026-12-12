import { ChevronLeft } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { APP_VERSION } from '@/lib/app-version';

import { FaqItem } from './FaqItem';
import { sharedGroupsEnabled } from '@/lib/flags';
import { QUESTIONS, SHARED_QUESTIONS } from './questions';

const TITLE = 'Preguntas frecuentes · Divizy';

/** `/preguntas`: the questions people ask before trusting Divizy. */
export function FaqPage() {
  const { hash, key } = useLocation();
  const navigate = useNavigate();
  // Opened from another screen of the app: "Volver" goes back there (with its
  // scroll and, for a shared link, its data). Opened directly: to the start.
  const cameFromApp = key !== 'default';

  useEffect(() => {
    const previous = document.title;
    document.title = TITLE;
    return () => {
      document.title = previous;
    };
  }, []);

  // `/preguntas#datos` opens that question and brings it into view.
  useEffect(() => {
    const id = decodeURIComponent(hash.slice(1));
    if (!questions().some((q) => q.id === id)) return;
    const element = document.getElementById(id);
    if (!(element instanceof HTMLDetailsElement)) return;
    element.open = true;
    element.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <div className='grid gap-4'>
      <Link
        to='/'
        onClick={(event) => {
          if (!cameFromApp) return;
          event.preventDefault();
          void navigate(-1);
        }}
        className='-ml-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-xl px-1 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40'
      >
        <ChevronLeft aria-hidden='true' className='size-5' />
        Volver
      </Link>
      <div className='grid gap-1'>
        <h1 className='text-2xl font-extrabold tracking-tight'>
          Preguntas frecuentes
        </h1>
        <p className='text-muted-foreground'>
          Lo que más nos preguntan sobre Divizy.
        </p>
      </div>
      <div className='grid gap-2'>
        {questions().map((item) => (
          <FaqItem key={item.id} item={item} />
        ))}
      </div>
      <p className='pt-2 text-center text-xs text-muted-foreground'>
        Versión {APP_VERSION}
      </p>
    </div>
  );
}

function questions() {
  return sharedGroupsEnabled()
    ? [...QUESTIONS, ...SHARED_QUESTIONS]
    : QUESTIONS;
}
