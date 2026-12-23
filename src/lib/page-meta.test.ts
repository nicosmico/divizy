import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  APP_SHELL_FILE,
  headTags,
  INDEXABLE_PAGES,
  renderHtml,
  SITE_URL,
  titleForPath,
} from './page-meta';

const read = (file: string) => readFileSync(resolve(file), 'utf8');

function parse(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    title: doc.title,
    canonical: doc.querySelector('link[rel=canonical]')?.getAttribute('href'),
    meta: (key: string) =>
      doc
        .querySelector(`meta[name="${key}"], meta[property="${key}"]`)
        ?.getAttribute('content'),
  };
}

describe('titleForPath', () => {
  it.each([
    ['/', 'Divizy: divide gastos en grupo, gratis y sin registro'],
    ['/preguntas', 'Preguntas frecuentes · Divizy'],
    ['/preguntas/', 'Preguntas frecuentes · Divizy'],
    ['/groups/abc/expenses', 'Divizy'],
    ['/g/abcdefghijklmnop', 'Divizy'],
  ])('%s', (path, title) => {
    expect(titleForPath(path)).toBe(title);
  });
});

describe('headTags', () => {
  it.each(INDEXABLE_PAGES)('$path se puede indexar', (page) => {
    const head = parse(headTags(page));
    expect(head.title).toBe(page.title);
    expect(head.meta('description')).toBe(page.description);
    expect(page.description.length).toBeLessThanOrEqual(160);
    expect(head.canonical).toBe(`${SITE_URL}${page.path}`);
    expect(head.meta('og:url')).toBe(head.canonical);
    expect(head.meta('robots')).toBeUndefined();
  });

  it('el resto de la app no se indexa ni apunta a otra página, pero tiene vista previa', () => {
    const head = parse(headTags());
    expect(head.meta('robots')).toBe('noindex');
    expect(head.canonical).toBeUndefined();
    expect(head.meta('og:url')).toBeUndefined();
    expect(head.meta('og:title')).toBeTruthy();
    expect(head.meta('og:image')).toBe(`${SITE_URL}/og-image.png`);
  });
});

describe('archivos del sitio', () => {
  it('index.html tiene el lugar para las etiquetas', () => {
    expect(
      parse(renderHtml(read('index.html'), INDEXABLE_PAGES[0])).title
    ).toBe(INDEXABLE_PAGES[0].title);
    expect(() => renderHtml('<head></head>')).toThrow('page-meta');
  });

  it('el sitemap lista justo las páginas indexables', () => {
    const urls = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)];
    expect(urls.map((match) => match[1])).toEqual(
      INDEXABLE_PAGES.map((page) => `${SITE_URL}${page.path}`)
    );
    expect(read('public/robots.txt')).toContain(
      `Sitemap: ${SITE_URL}/sitemap.xml`
    );
  });

  it('firebase.json sirve el HTML de cada página y, al final, el de la app', () => {
    const { hosting } = JSON.parse(read('firebase.json')) as {
      hosting: { rewrites: { source?: string; destination: string }[] };
    };
    expect(hosting.rewrites).toEqual([
      ...INDEXABLE_PAGES.slice(1).map((page) => ({
        source: page.path,
        destination: `/${page.file}`,
      })),
      { regex: '^[^.]*$', destination: `/${APP_SHELL_FILE}` },
    ]);
  });
});
