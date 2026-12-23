// Generates public/og-image.png (1200x630), the picture of a shared link.
//   PW_CHROMIUM_PATH=/path/to/chrome node scripts/generate-og-image.mjs
// Output is committed; run it only if the logo, the slogan or the colors change.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicDir = new URL('../public/', import.meta.url);
const logo = readFileSync(new URL('favicon.svg', publicDir), 'utf8')
  // The badge has the color of the background: keep only the glyph, larger.
  .replace(/<rect [^>]*\/>/, '')
  .replace(
    'viewBox="0 0 32 32"',
    'viewBox="9 9 14 14" width="150" height="150"'
  );

// Colors of the brand (docs/design-system.md): --primary and --primary-foreground.
const html = `<body style="margin:0;width:1200px;height:630px;box-sizing:border-box;padding:0 96px;display:flex;flex-direction:column;justify-content:center;background:#14305f;color:#d6fec2;font-family:system-ui,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif">
  <div style="display:flex;align-items:center;gap:28px;font-size:104px;font-weight:800;letter-spacing:-3px">${logo}Divizy</div>
  <div style="margin-top:44px;font-size:68px;font-weight:800;line-height:1.15;letter-spacing:-1.5px;color:#fff">Menos transferencias.<br>Divide simple.</div>
  <div style="margin-top:36px;font-size:34px">Gratis, sin anuncios y sin crear cuenta</div>
</body>`;

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  await page.setContent(html);
  await page.screenshot({
    path: fileURLToPath(new URL('og-image.png', publicDir)),
  });
  console.log('public/og-image.png (1200x630)');
} finally {
  await browser.close();
}
