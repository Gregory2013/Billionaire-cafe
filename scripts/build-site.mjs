import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staticDir = path.join(rootDir, 'site-dist', 'static');
const webDir = path.join(rootDir, 'site-dist', 'web');
const functionsDir = path.join(rootDir, 'functions');

await rm(webDir, { recursive: true, force: true });
await mkdir(webDir, { recursive: true });
await mkdir(functionsDir, { recursive: true });

await cp(staticDir, webDir, {
  recursive: true,
  filter: source => {
    const relative = path.relative(staticDir, source);
    return relative !== 'admin.html' && relative !== path.join('assets', 'admin.js');
  }
});

const adminHtml = (await readFile(path.join(staticDir, 'admin.html'), 'utf8'))
  .replaceAll('./assets/', '/assets/')
  .replace('href="./"', 'href="/"')
  .replace('src="/assets/admin.js"', 'src="/functions/v1/app/admin.js"');
const adminScript = (await readFile(path.join(staticDir, 'assets', 'admin.js'), 'utf8'))
  .replace(/(from\s*["'])\.\//g, '$1/assets/');

await writeFile(path.join(functionsDir, 'admin-assets.ts'), `export const adminPage = ${JSON.stringify(adminHtml)};\nexport const adminScript = ${JSON.stringify(adminScript)};\n`);
console.log('Qoder Sites output ready in site-dist/web with protected admin assets in functions/.');
