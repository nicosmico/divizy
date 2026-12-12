import { ChevronDown, Gift, Plus, Smartphone, UserRoundX } from 'lucide-react';
import { useMemo, useRef } from 'react';
import { Link } from 'react-router';

import { HelpLink } from '@/components/help-link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FaqItem, faqQuestions } from '@/features/faq';
import { sharedGroupsEnabled } from '@/lib/flags';
import {
  buildExampleGroup,
  LazyExplanationPlayer,
} from '@/features/explanation';
import { HeroScene } from './HeroScene';

/** Why it is safe to try Divizy (decision 234): true to the FAQ and ADR 0012. */
const STRENGTHS = [
  { icon: Gift, text: 'Gratis, sin anuncios' },
  { icon: UserRoundX, text: 'Sin cuentas ni registro' },
  { icon: Smartphone, text: 'Tus grupos se quedan en tu teléfono' },
] as const;

/** With Shared groups the promise names its exception (ADR 0015). */
const SHARED_STORAGE_TEXT =
  'Tus grupos se quedan en tu teléfono, salvo los que invitas a editar';

/** The first three of these that exist (`compartir` only with shared groups). */
const WELCOME_QUESTIONS = ['datos', 'compartir', 'costo', 'otro-telefono'];

/**
 * "Mis grupos" without groups, in three sections (decisions 90 and 238): the
 * cover (what Divizy is and what to tap), the animated example of how it
 * computes who owes whom, and a few questions. The example is a real group
 * built in memory with the domain; it is never saved.
 */
export function Welcome() {
  const example = useMemo(() => buildExampleGroup(), []);
  const exampleRef = useRef<HTMLElement>(null);
  const exampleHeadingRef = useRef<HTMLHeadingElement>(null);

  // A hash link would change the route: scroll and move focus by hand.
  const showExample = () => {
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    exampleRef.current?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
    exampleHeadingRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className='grid gap-10'>
      {/* The cover fills what is left under the 4rem header (AppLayout), so
          the button and the cue are always in the first screen; if the
          content does not fit (a 320x568 phone) it just grows. */}
      <section
        aria-labelledby='bienvenida-titulo'
        className='flex min-h-[calc(100svh-4rem)] flex-col'
      >
        <div className='my-auto grid gap-6 py-6'>
          <HeroScene group={example} />
          <div className='grid gap-2 text-center'>
            <h1
              id='bienvenida-titulo'
              className='text-3xl font-extrabold tracking-tight'
            >
              Divide gastos sin enredos
            </h1>
            <p className='text-muted-foreground'>
              Anota quién pagó qué y Divizy te dice quién le transfiere a quién.
            </p>
          </div>
          <div className='grid gap-4'>
            <Button asChild size='lg'>
              <Link to='/groups/new'>
                <Plus aria-hidden='true' /> Crear mi primer grupo
              </Link>
            </Button>
            <ul
              aria-label='Por qué Divizy'
              className='mx-auto grid w-fit gap-2 text-sm text-foreground'
            >
              {STRENGTHS.map(({ icon: Icon, text }) => (
                <li key={text} className='flex items-center gap-2.5'>
                  <Icon
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                  {Icon === Smartphone && sharedGroupsEnabled()
                    ? SHARED_STORAGE_TEXT
                    : text}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <button
          type='button'
          onClick={showExample}
          className='mx-auto mb-2 flex flex-col items-center rounded-xl px-4 py-2 text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40'
        >
          Ver cómo funciona
          <ChevronDown
            aria-hidden='true'
            className='size-5 animate-bounce motion-reduce:animate-none'
          />
        </button>
      </section>
      <section ref={exampleRef} className='grid scroll-mt-4 gap-3'>
        <h2
          ref={exampleHeadingRef}
          id='como-funciona'
          tabIndex={-1}
          className='text-lg font-bold outline-none'
        >
          Así se calcula, con un ejemplo
        </h2>
        <Card className='gap-3 rounded-card p-4'>
          <LazyExplanationPlayer
            group={example}
            settleAtEnd
            startWhenVisible
            label='Ejemplo animado: un asado entre Ana, Beto y Carla'
          />
        </Card>
      </section>
      <section className='grid gap-2'>
        <h2 className='text-lg font-bold'>Preguntas frecuentes</h2>
        {faqQuestions(sharedGroupsEnabled())
          .filter((q) => WELCOME_QUESTIONS.includes(q.id))
          .slice(0, 3)
          .map((item) => (
            <FaqItem key={item.id} item={item} />
          ))}
        <HelpLink to='/preguntas'>Ver todas las preguntas</HelpLink>
      </section>
    </div>
  );
}
