import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';

import { FaqInstallAnswer } from '@/features/install';

export interface Question {
  /** Stable slug: `/preguntas#<id>` opens and scrolls to the question. */
  id: string;
  question: string;
  answer: ReactNode;
}

export const REPOSITORY_URL = 'https://github.com/nicosmico/divizy';

/**
 * The FAQ copy, in one place. The numbers in `pruebas` are rounded on purpose
 * (see "Números en Preguntas frecuentes" in docs/testing.md).
 */
export const QUESTIONS: readonly Question[] = [
  {
    id: 'datos',
    question: '¿Dónde se guardan mis datos?',
    answer: (
      <>
        <p>
          Solo en este teléfono o computador, en tu navegador. Divizy no tiene
          cuentas ni un servidor donde queden tus gastos: nadie más los ve.
        </p>
        <p>
          Por lo mismo, si borras los datos del navegador (o el historial con
          «datos de sitios»), tus grupos se borran. Si usas Divizy en otro
          navegador, empiezas de cero.
        </p>
        <p>
          Lo único que sale de tu dispositivo es una medición anónima de uso,
          sin nombres ni montos; la explicamos en «¿Divizy mide algo?».
        </p>
      </>
    ),
  },
  {
    id: 'medicion',
    question: '¿Divizy mide algo?',
    answer: (
      <>
        <p>
          Sí, de forma anónima y solo para mejorar la app: contamos cómo se usa
          Divizy (por ejemplo, cuántos grupos se crean) y los errores que
          aparecen, para saber qué arreglar primero.
        </p>
        <p>
          Nunca enviamos nombres, montos ni el contenido de tus grupos. No
          usamos cookies, no sabemos quién eres y nada de esto te sigue a otros
          sitios.
        </p>
      </>
    ),
  },
  {
    id: 'compartir',
    question: '¿Quién puede ver un grupo que comparto?',
    answer: (
      <>
        <p>
          Solo quien tenga el link. Los datos del grupo van dentro del mismo
          link, en una parte que el navegador nunca envía a nuestro servidor.
        </p>
        <p>
          Es una foto del grupo en ese momento: quien lo abre puede mirarlo,
          pero no editarlo. Si después cambias algo, comparte un link nuevo.
        </p>
      </>
    ),
  },
  {
    id: 'editar-compartido',
    question: '¿Puedo editar un grupo que me compartieron?',
    answer: (
      <>
        <p>
          Sí: abre el link y toca «Hacer una copia editable». Se crea un grupo
          nuevo en tu teléfono con los gastos y pagos de esa captura, y ahí
          puedes cambiar lo que quieras.
        </p>
        <p>
          Es una copia aparte, sin sincronización: lo que cambies no le llega a
          quien te compartió el link, y lo que cambie esa persona no aparece en
          tu copia. Para ver sus cambios, pídele un link nuevo.
        </p>
      </>
    ),
  },
  {
    id: 'costo',
    question: '¿Necesito cuenta? ¿Cuesta algo?',
    answer: <p>No y no. Divizy es gratis, sin cuentas y sin anuncios.</p>,
  },
  {
    id: 'otro-telefono',
    question: '¿Puedo usarla en otro teléfono?',
    answer: (
      <p>
        Tus grupos no se sincronizan entre dispositivos, porque se guardan solo
        en el tuyo. Para que otros vean un grupo, compártelo con un link.
      </p>
    ),
  },
  {
    id: 'instalar',
    question: '¿Se puede instalar como app?',
    answer: <FaqInstallAnswer />,
  },
  {
    id: 'cuentas',
    question: '¿Cómo sé que las cuentas están bien?',
    answer: (
      <>
        <p>
          En Saldos, «Ver cómo se calculó» muestra el paso a paso: qué pagó cada
          uno, cómo se dividió cada gasto y cuánto le toca.
        </p>
        <p>
          Divizy trabaja con montos exactos: nunca pierde ni inventa un peso. Si
          al dividir sobra un peso (por ejemplo, $10.000 entre 3), se le asigna
          a alguien y queda a la vista en su parte.
        </p>
      </>
    ),
  },
  {
    id: 'transferencias',
    question: '¿Por qué me sugiere estas transferencias?',
    answer: (
      <>
        <p>
          Busca la menor cantidad posible de transferencias para que todos
          queden al día. Cuando alguien tiene que pagarle a más de una persona,
          es quien más debe el que reparte.
        </p>
        <p>
          Son una sugerencia: pueden pagarse como prefieran. Si el grupo va a ir
          pagando de a poco, activa «Registrar pagos» (al editar el grupo o en
          la tarjeta de Saldos) y Divizy recalcula con las transferencias que
          marques como pagadas.
        </p>
      </>
    ),
  },
  {
    id: 'pruebas',
    question: 'Para los más técnicos: ¿cómo lo probamos?',
    answer: (
      <>
        <p>Cada cambio pasa por pruebas automáticas antes de publicarse:</p>
        <ul className='grid list-disc gap-1.5 pl-5'>
          <li>
            Más de 500 pruebas solo del cálculo (divisiones, saldos y
            transferencias) y más de 1.400 en total.
          </li>
          <li>
            Pruebas con miles de grupos generados al azar, comparadas con un
            cálculo de referencia hecho por separado.
          </li>
          <li>
            Pruebas de las propias pruebas: metemos errores a propósito en el
            cálculo para confirmar que las pruebas los atrapan.
          </li>
          <li>
            Unas 100 pruebas de punta a punta, como si fuera una persona usando
            la app, en Chrome y en Safari de iPhone.
          </li>
          <li>
            Pruebas de accesibilidad y de que las pantallas no cambien sin
            querer.
          </li>
        </ul>
        <p>
          Y el código es abierto: cualquiera puede{' '}
          <a
            href={REPOSITORY_URL}
            target='_blank'
            rel='noopener noreferrer'
            className='rounded-sm font-medium text-primary underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40'
          >
            revisarlo en GitHub
            <ExternalLink
              aria-hidden='true'
              className='ml-1 inline size-3.5 align-[-0.125em]'
            />
            <span className='sr-only'> (se abre en otra pestaña)</span>
          </a>
          .
        </p>
      </>
    ),
  },
];

/** `/preguntas#datos` once Shared groups exist: the exception is said up front. */
const SHARED_DATA_ANSWER: Question = {
  id: 'datos',
  question: '¿Dónde se guardan mis datos?',
  answer: (
    <>
      <p>
        En este teléfono o computador, en tu navegador. Divizy no tiene cuentas.
      </p>
      <p>
        La excepción son los grupos que invitas a editar: esos se guardan en
        internet (en Firebase, de Google) para que todos los del grupo los vean
        al día. Solo entra quien tiene uno de sus links.
      </p>
      <p>
        Si borras los datos del navegador, tus grupos locales se borran. Lo
        único que sale de tu dispositivo, aparte de los grupos compartidos, es
        una medición anónima de uso, sin nombres ni montos.
      </p>
    </>
  ),
};

/** Questions about Shared groups (ADR 0015). */
export const SHARED_QUESTIONS: readonly Question[] = [
  {
    id: 'invitar-editar',
    question: '¿Cómo anotamos gastos entre varios en el mismo grupo?',
    answer: (
      <>
        <p>
          En el grupo, toca «Invitar a editar». El grupo pasa a guardarse en
          internet y te damos dos links: uno para editar y uno para ver.
        </p>
        <p>
          Quien abre el link para editar puede agregar y cambiar gastos, pagos y
          miembros, y todos ven los cambios al tiro. Con el link para ver, el
          grupo se ve siempre al día pero no se puede cambiar. Nadie necesita
          cuenta.
        </p>
      </>
    ),
  },
  {
    id: 'links-compartido',
    question: '¿Qué hago si un link llegó a quien no debía?',
    answer: (
      <>
        <p>
          En el grupo, abre «Compartir links» y toca «Cambiar link». El link de
          antes deja de servir para entrar; quienes ya estaban en el grupo
          siguen igual.
        </p>
        <p>
          El «Historial de cambios» muestra quién hizo qué, según el nombre que
          eligió cada teléfono en «¿Quién eres?».
        </p>
      </>
    ),
  },
  {
    id: 'sin-conexion',
    question: '¿Puedo anotar gastos sin señal?',
    answer: (
      <>
        <p>
          Sí: en un grupo compartido puedes agregar gastos sin conexión. Se ven
          con un reloj hasta que vuelve la señal y se suben solos.
        </p>
        <p>
          Editar, eliminar o cambiar miembros necesita conexión, para que nunca
          se pise el cambio de otra persona. Si dos editan el mismo gasto a la
          vez, gana el primero que guarda y al otro se le avisa.
        </p>
      </>
    ),
  },
  {
    id: 'compartido-borrado',
    question: '¿Un grupo compartido se borra alguna vez?',
    answer: (
      <>
        <p>
          Sí, si nadie lo abre en 12 meses. Cada vez que alguien del grupo lo
          abre, el plazo vuelve a empezar, así que un grupo que se usa no se
          borra nunca.
        </p>
        <p>
          Una vez al mes borramos los grupos compartidos vencidos, con sus links
          y su historial de cambios. Los grupos que solo están en tu teléfono no
          se borran: siguen siendo solo tuyos.
        </p>
      </>
    ),
  },
];

/**
 * The questions to show. With Shared groups on (`VITE_SHARED_GROUPS`),
 * «¿Dónde se guardan mis datos?» names the exception and the Shared group
 * questions follow «¿Puedo editar un grupo que me compartieron?».
 */
export function faqQuestions(shared: boolean): readonly Question[] {
  if (!shared) return QUESTIONS;
  const list = QUESTIONS.map((q) =>
    q.id === 'datos' ? SHARED_DATA_ANSWER : q
  );
  const at = list.findIndex((q) => q.id === 'editar-compartido') + 1;
  return [...list.slice(0, at), ...SHARED_QUESTIONS, ...list.slice(at)];
}
