/**
 * What search engines and link previews read about each page. Plain data and
 * strings (no React, no `@/` imports): `vite.config.ts` writes it into the
 * HTML at build time and the app uses the same titles while navigating.
 */
export const SITE_URL = 'https://divizy.web.app';

const DEFAULT_TITLE = 'Divizy';
const OG_IMAGE_ALT = 'Divizy: menos transferencias, divide simple';

interface IndexablePage {
  path: string;
  /** Name of the HTML file in `dist/` (see the rewrites in `firebase.json`). */
  file: string;
  title: string;
  description: string;
}

const HOME: IndexablePage = {
  path: '/',
  file: 'index.html',
  title: 'Divizy: divide gastos en grupo, gratis y sin registro',
  description:
    'Anota quién pagó qué y Divizy te dice quién le transfiere a quién, con menos transferencias. Gratis, sin anuncios y sin crear cuenta.',
};

/** The only pages meant for search engines; the sitemap lists the same ones. */
export const INDEXABLE_PAGES: readonly IndexablePage[] = [
  HOME,
  {
    path: '/preguntas',
    file: 'preguntas.html',
    title: 'Preguntas frecuentes · Divizy',
    description:
      'Dónde se guardan tus datos, cuánto cuesta, cómo se calculan las cuentas y por qué Divizy sugiere esas transferencias.',
  },
];

/** Every other route (groups, shared links, unknown addresses). */
export const APP_SHELL_FILE = 'app.html';

/** Title of the browser tab. Never includes the name of a group. */
export function titleForPath(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  return (
    INDEXABLE_PAGES.find((page) => page.path === path)?.title ?? DEFAULT_TITLE
  );
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * The `<head>` tags of an indexable page or, without one, of the app shell:
 * `noindex` and no address, because a shared link gives access to its group
 * and a preview must never point to another page. It still has a preview.
 */
export function headTags(page?: IndexablePage): string {
  const { title, description } = page ?? HOME;
  const url = page && `${SITE_URL}${page.path}`;
  const meta = (attribute: 'name' | 'property', key: string, value: string) =>
    `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`;
  const tags = [
    `<title>${escapeHtml(page ? title : DEFAULT_TITLE)}</title>`,
    meta('name', 'description', description),
    url
      ? `<link rel="canonical" href="${url}" />`
      : meta('name', 'robots', 'noindex'),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'Divizy'),
    meta('property', 'og:locale', 'es_CL'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    ...(url ? [meta('property', 'og:url', url)] : []),
    meta('property', 'og:image', `${SITE_URL}/og-image.png`),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', OG_IMAGE_ALT),
    meta('name', 'twitter:card', 'summary_large_image'),
  ];
  if (page === HOME) {
    // Tells Google the name of the site ("Divizy", not "web.app").
    const site = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Divizy',
      url: `${SITE_URL}/`,
    };
    tags.push(
      `<script type="application/ld+json">${JSON.stringify(site)}</script>`
    );
  }
  return tags.join('\n    ');
}

/** Where `index.html` leaves room for the tags. */
export const HEAD_PLACEHOLDER = '<!-- page-meta -->';

/** Fills the template; fails the build if the placeholder is gone. */
export function renderHtml(template: string, page?: IndexablePage): string {
  if (!template.includes(HEAD_PLACEHOLDER)) {
    throw new Error(`index.html must contain ${HEAD_PLACEHOLDER}`);
  }
  return template.replace(HEAD_PLACEHOLDER, () => headTags(page));
}
