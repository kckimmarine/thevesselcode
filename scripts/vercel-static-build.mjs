#!/usr/bin/env node
/**
 * Vercel production build — copy static web assets into dist/.
 * Serverless routes stay in api/ at repo root (not copied here).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const out = join(root, 'dist');
const isCfPages =
  process.env.CF_PAGES === '1' || String(process.env.CF_PAGES || '').toLowerCase() === 'true';

const STATIC_PATHS = [
  'home',
  'services',
  'underwater-services',
  'mro',
  'ship-repair-korea',
  'ship-repair-chandler-korea',
  'sm',
  'contact-us',
  'forum',
  'insights',
  'toolkit.html',
  'impa',
  'store-public.html',
  'manifest.json',
  'manifest-sm.json',
  'sw.js',
  'service-worker.js',
  'css',
  'js',
  'vendor',
  'icons',
  'data',
  'admin',
  'downloads',
];

const marketFeed = spawnSync('node', ['scripts/fetch-market-feed.mjs', '--build'], {
  cwd: root,
  stdio: 'inherit',
});
if (marketFeed.status !== 0) {
  console.warn('WARN market feed fetch exited non-zero (continuing with cached/baseline)');
}

const fleetIndexPath = join(root, 'public', 'data', 'fleet', 'fleet-index.json');
const shouldIngestFleet =
  process.env.FLEET_INGEST === '1' || !existsSync(fleetIndexPath);
if (shouldIngestFleet) {
  const fleet = spawnSync('node', ['scripts/ingest-global-fleet.mjs'], { cwd: root, stdio: 'inherit' });
  if (fleet.status !== 0) process.exit(fleet.status ?? 1);
} else {
  console.log('OK public/data/fleet (cached fleet-index.json)');
}

const domainArchives = spawnSync('node', ['scripts/ingest-domain-archives.mjs'], { cwd: root, stdio: 'inherit' });
if (domainArchives.status !== 0) {
  console.warn('WARN domain archive ingest exited non-zero (continuing with existing knowledge base)');
}

const smoke = spawnSync('node', ['scripts/smoke-web-demo.mjs'], { cwd: root, stdio: 'inherit' });
if (smoke.status !== 0) process.exit(smoke.status ?? 1);

const maritimeRegs = spawnSync('node', ['scripts/build-maritime-regulations.mjs'], { cwd: root, stdio: 'inherit' });
if (maritimeRegs.status !== 0) process.exit(maritimeRegs.status ?? 1);

spawnSync('node', ['scripts/merge-impa-chapters.mjs'], { cwd: root, stdio: 'inherit' });

const seoIndex = spawnSync('node', ['scripts/generate-impa-seo-index.mjs'], { cwd: root, stdio: 'inherit' });
if (seoIndex.status !== 0) process.exit(seoIndex.status ?? 1);

const sitemap = spawnSync('node', ['scripts/generate-sitemap.mjs'], { cwd: root, stdio: 'inherit' });
if (sitemap.status !== 0) process.exit(sitemap.status ?? 1);

const mroHubs = spawnSync('node', ['scripts/build-mro-hub-pages.mjs'], { cwd: root, stdio: 'inherit' });
if (mroHubs.status !== 0) process.exit(mroHubs.status ?? 1);

const shouldPingSitemaps =
    process.env.PING_SITEMAPS === '1'
    || process.env.VERCEL === '1'
    || process.env.NETLIFY === 'true'
    || process.env.CF_PAGES === '1';
if (shouldPingSitemaps) {
  const ping = spawnSync('node', ['scripts/ping-sitemaps.mjs'], { cwd: root, stdio: 'inherit' });
  if (ping.status !== 0) {
    console.warn('WARN sitemap ping failed (non-fatal)');
  }
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const rel of STATIC_PATHS) {
  const src = join(root, rel);
  if (!existsSync(src)) {
    console.error('MISSING static asset:', rel);
    process.exit(1);
  }
  if (isCfPages && rel === 'downloads') {
    // Cloudflare Worker assets: 25 MiB max per file; installers stay on GitHub/Vercel CDN.
    mkdirSync(join(out, 'downloads'), { recursive: true });
    const installersJson = join(src, 'installers.json');
    if (existsSync(installersJson)) {
      cpSync(installersJson, join(out, 'downloads', 'installers.json'));
    }
    console.log('OK downloads/ (installers.json only; CF_PAGES skips Setup.exe)');
    continue;
  }
  cpSync(src, join(out, rel), { recursive: true });
  console.log('OK', rel);
}

const publicData = join(root, 'public', 'data');
if (existsSync(publicData)) {
  cpSync(publicData, join(out, 'data'), { recursive: true });
  console.log('OK public/data → data/');
}

const publicAssets = join(root, 'public', 'assets');
if (existsSync(publicAssets)) {
  cpSync(publicAssets, join(out, 'assets'), { recursive: true });
  console.log('OK public/assets → assets/');
}

const publicDir = join(root, 'public');
for (const file of ['robots.txt', 'llms.txt', 'sitemap.xml', 'sitemap-core.xml']) {
  const src = join(publicDir, file);
  if (existsSync(src)) {
    cpSync(src, join(out, file));
    console.log('OK public/', file, '→ dist/');
  }
}
if (existsSync(publicDir)) {
  for (const file of readdirSync(publicDir)) {
    if (/^sitemap-store-\d+\.xml$/.test(file)) {
      cpSync(join(publicDir, file), join(out, file));
      console.log('OK public/', file, '→ dist/');
    }
  }
}

// PMS SPA at /app.html — no dist/index.html so Vercel host rewrites apply at /
cpSync(join(root, 'index.html'), join(out, 'app.html'));
const pmsShell = readFileSync(join(out, 'app.html'), 'utf8');
if (!pmsShell.includes('TVC-PMS') && !pmsShell.includes('TVC_App')) {
  console.error('FAIL dist/app.html is not PMS shell');
  process.exit(1);
}
const marketingHome = readFileSync(join(out, 'home', 'index.html'), 'utf8');
if (!marketingHome.includes('marketing-shell.js')) {
  console.error('FAIL dist/home/index.html is not marketing home');
  process.exit(1);
}
if (isCfPages) {
  cpSync(join(out, 'home', 'index.html'), join(out, 'index.html'));
  console.log('OK dist/index.html ← CF Worker/Pages root (marketing home)');
} else if (existsSync(join(out, 'index.html'))) {
  console.error('FAIL dist/index.html must not exist (blocks Vercel host rewrites)');
  process.exit(1);
}
console.log('OK dist/app.html ← PMS shell');
console.log('OK dist/home/index.html ← marketing home (served via rewrite)');

const routes = spawnSync('node', ['scripts/generate-hosting-routes.mjs'], { cwd: root, stdio: 'inherit' });
if (routes.status !== 0) process.exit(routes.status ?? 1);

if (isCfPages) {
  writeFileSync(
    join(out, '.assetsignore'),
    '# Cloudflare Workers static assets (25 MiB/file max)\ndownloads/**\n**/*.exe\n',
    'utf8',
  );
  console.log('OK dist/.assetsignore ← exclude large installers');
}

console.log('\nStatic build complete → dist/');
