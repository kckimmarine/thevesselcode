#!/usr/bin/env node
/**
 * Verify IMPA programmatic SEO pages and chunked sitemaps.
 * Run: node scripts/test-seo-sitemap.mjs
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const require = createRequire(import.meta.url);
const TEST_CODE = '812101';
const CANONICAL_ORIGIN = 'https://www.thevesselcode.com';
const HUB_CODES = [
    '812101', '812105', '812204', '812312', '812851',
    '590101', '590203', '590705', '590102', '590105',
    '791201', '791301',
];

function run(label, cmd, args) {
    const result = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) throw new Error(`${label} failed`);
}

const results = [];
function check(name, ok, detail = '') {
    results.push({ name, ok, detail });
    console.log(ok ? 'OK' : 'FAIL', name, detail ? `— ${detail}` : '');
}

function assertValidXml(label, xml) {
    check(`${label} is well-formed xml`, xml.startsWith('<?xml'));
    check(`${label} has closing root`, /(<\/urlset>|<\/sitemapindex>)\s*$/.test(xml.trim()));
}

run('merge', 'node', ['scripts/merge-impa-chapters.mjs']);
run('seo-index', 'node', ['scripts/generate-impa-seo-index.mjs']);
run('sitemap', 'node', ['scripts/generate-sitemap.mjs']);

const impaSeo = require('../api/_lib/impaSeo.js');
const item = impaSeo.getItemByCode(TEST_CODE);
check(`${TEST_CODE} exists in seo index`, !!item?.name, item?.name || 'missing');

const html = impaSeo.buildStoreItemHtml(item);
check('default seo origin is www', impaSeo.storeSeoOrigin() === CANONICAL_ORIGIN);
const underwaterChapters = new Set(['23', '25', '33', '59', '79', '81']);
const underwaterCopy = 'Underwater Hull Cleaning, UWILD Class Survey &amp; Propeller Polishing in Korea (Busan · Ulsan · Yeosu)';
for (const chapter of underwaterChapters) {
    const code = Object.keys(impaSeo.loadIndex().items).find((candidate) => candidate.startsWith(chapter));
    const chapterItem = code ? impaSeo.getItemByCode(code) : null;
    const chapterHtml = chapterItem ? impaSeo.buildStoreItemHtml(chapterItem) : '';
    check(
        `chapter ${chapter} links to underwater services`,
        chapterHtml.includes(`<a href="/underwater-services">${underwaterCopy}</a>`),
        code || 'no chapter item found',
    );
}
const nonUnderwaterCode = Object.keys(impaSeo.loadIndex().items)
    .find((code) => !underwaterChapters.has(code.slice(0, 2)));
const nonUnderwaterItem = nonUnderwaterCode ? impaSeo.getItemByCode(nonUnderwaterCode) : null;
const nonUnderwaterHtml = nonUnderwaterItem ? impaSeo.buildStoreItemHtml(nonUnderwaterItem) : '';
check('other chapters omit underwater service copy', !nonUnderwaterHtml.includes(underwaterCopy));
const pageTitle = impaSeo.buildPageTitle(item);
const escTitle = pageTitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const primaryHeading = impaSeo.buildPrimaryHeading(item);
const escHeading = primaryHeading.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
check('html title format', html.includes(`<title>${escTitle}</title>`));
check('title serp max length', pageTitle.length <= impaSeo.SERP_TITLE_MAX_LEN, String(pageTitle.length));
check(
    'html h1 format',
    html.includes(`<span class="impa-detail-unified-badge">IMPA ${TEST_CODE}</span>`)
        && html.includes('<h1 class="impa-detail-unified-title">')
        && html.includes(`<h1 class="impa-detail-unified-title">${escHeading}</h1>`),
);
check('html no duplicate microdata product', !html.includes('itemtype="https://schema.org/Product"'));
check('html json-ld seller', html.includes('"seller"'));
check('html json-ld validFrom', html.includes('"validFrom"'));
check('html json-ld merchant return policy', html.includes('MerchantReturnPolicy') || html.includes('hasMerchantReturnPolicy'));
check('html json-ld shipping details', html.includes('OfferShippingDetails') || html.includes('shippingDetails'));
const ogTitle = impaSeo.buildOgTitle(item);
const escOgTitle = ogTitle.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
check('html og:title format', html.includes(`<meta property="og:title" content="${escOgTitle}">`));
check(
    'html og:description rfq copy',
    html.includes('instant quotation at Busan')
        || html.includes('24/7 port delivery')
        || html.includes('instant quotation'),
);
check(
    'html og:image hero url',
    html.includes(`<meta property="og:image" content="${CANONICAL_ORIGIN}/data/product-photos/${TEST_CODE}.webp">`)
        || html.includes('<meta property="og:image" content="https://www.thevesselcode.com/data/plates/'),
);
check('html json-ld mpn', html.includes('"mpn"'));
check('html json-ld offers', html.includes('"offers"') && (html.includes('"@type":"Offer"') || html.includes('"@type": "Offer"')));
check('html json-ld offer price', html.includes('"price":"0.00"') || html.includes('"price": "0.00"'));
check('html json-ld offer currency', html.includes('"priceCurrency":"USD"') || html.includes('"priceCurrency": "USD"'));
check('html json-ld offer availability', html.includes('schema.org/InStock'));
check('html json-ld invoice price type', html.includes('schema.org/InvoicePrice'));
check('html json-ld marine category', html.includes('"Marine Stores"'));
check('html json-ld product', html.includes('"@type":"Product"') || html.includes('"@type": "Product"'));
check('html json-ld aggregateRating', html.includes('AggregateRating') && html.includes('"ratingValue"'));
check('html json-ld techarticle', html.includes('"@type":"TechArticle"') || html.includes('"@type": "TechArticle"'));
check('html canonical uses www', html.includes(`<link rel="canonical" href="${CANONICAL_ORIGIN}/store/${TEST_CODE}">`));
check('html og:url uses www', html.includes(`<meta property="og:url" content="${CANONICAL_ORIGIN}/store/${TEST_CODE}">`));
check('html meta description', html.includes('Verified technical drawing, dimensions, JIS/DIN specs'));
check(
    'html json-ld aggregate rating value',
    html.includes('"aggregateRating"')
        && (html.includes('"ratingValue":"4.9"') || html.includes('"ratingValue": "4.9"')),
);
check(
    'html hero alt text',
    html.includes('reference product photo (illustrative)')
        || html.includes('Technical Drawing and Catalog Plate'),
);
check('html json-ld breadcrumb', html.includes('BreadcrumbList'));
check(
    'html spec table',
    html.includes('impa-shipserv-spec-wrap')
        && html.includes('<table class="impa-shipserv-spec-table spec-table">'),
);
check('html rating row', html.includes('<th scope="row">Rating</th>'));
check('html material row', html.includes('<th scope="row">Material</th>'));
check('html standard unit row', html.includes('<th scope="row">Standard Unit</th>'));
check(
    'html catalog cta',
    html.includes('class="btn-toolkit"')
        && html.includes(`href="https://www.thevesselcode.com/impa?impa=${TEST_CODE}"`)
        && html.includes('Open IMPA Catalog'),
);
check('html tvc-sm conversion banner', html.includes('class="tvc-sm-banner"'));
check('html fleet pilot cta', html.includes('inquiry=poc') || html.includes('14-Day Free PoC'));
check('html related items links', html.includes('class="related-items"') && html.includes(`href="https://www.thevesselcode.com/store/`));
check('html plate img dimensions', html.includes('width="560"') && html.includes('height="420"'));
check('html preconnect', html.includes('rel="preconnect"'));

const handler = require('../api/store/[code].js');
const mockRes = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) {
        this.headers[key.toLowerCase()] = value;
    },
    status(code) {
        this.statusCode = code;
        return this;
    },
    send(body) {
        this.body = body;
        return this;
    },
    end() {
        return this;
    },
};

await handler({ method: 'GET', query: { code: TEST_CODE } }, mockRes);
check('/store handler returns 200', mockRes.statusCode === 200, String(mockRes.statusCode));
check('/store handler html body', typeof mockRes.body === 'string' && mockRes.body.includes('spec-table'));

const notFoundRes = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) {
        this.headers[key.toLowerCase()] = value;
    },
    status(code) {
        this.statusCode = code;
        return this;
    },
    send(body) {
        this.body = body;
        return this;
    },
};
await handler({ method: 'GET', query: { code: '999999' } }, notFoundRes);
check('/store missing code returns 404', notFoundRes.statusCode === 404);
check('/store missing code has search link', String(notFoundRes.body).includes('Search catalog for IMPA'));

const sitemapIndex = readFileSync(join(root, 'public', 'sitemap.xml'), 'utf8');
assertValidXml('sitemap.xml', sitemapIndex);
check('sitemap index references core pages', sitemapIndex.includes('sitemap-core.xml'));
check('sitemap index references store chunk', sitemapIndex.includes('sitemap-store-1.xml'));
const seoIndex = JSON.parse(readFileSync(join(root, 'api', '_data', 'impa-seo-index.json'), 'utf8'));
const seoCount = Number(seoIndex.count) || Object.keys(seoIndex.items || {}).length;
if (seoCount > 10_000) {
    check('sitemap index references store chunk 2', sitemapIndex.includes('sitemap-store-2.xml'));
    const storeChunk2Path = join(root, 'public', 'sitemap-store-2.xml');
    check('sitemap-store-2.xml exists', existsSync(storeChunk2Path));
    if (existsSync(storeChunk2Path)) {
        const storeChunk2 = readFileSync(storeChunk2Path, 'utf8');
        assertValidXml('sitemap-store-2.xml', storeChunk2);
        const chunk2Count = Math.min(10_000, Math.max(0, seoCount - 10_000));
        check('store chunk 2 url count', (storeChunk2.match(/<loc>/g) || []).length === chunk2Count);
    }
}
if (seoCount > 20_000) {
    check('sitemap index references store chunk 3', sitemapIndex.includes('sitemap-store-3.xml'));
    const storeChunk3Path = join(root, 'public', 'sitemap-store-3.xml');
    check('sitemap-store-3.xml exists', existsSync(storeChunk3Path));
    if (existsSync(storeChunk3Path)) {
        const storeChunk3 = readFileSync(storeChunk3Path, 'utf8');
        assertValidXml('sitemap-store-3.xml', storeChunk3);
        const chunk3Count = Math.min(10_000, Math.max(0, seoCount - 20_000));
        check('store chunk 3 url count', (storeChunk3.match(/<loc>/g) || []).length === chunk3Count);
    }
}
if (seoCount > 30_000) {
    check('sitemap index references store chunk 4', sitemapIndex.includes('sitemap-store-4.xml'));
    const storeChunk4Path = join(root, 'public', 'sitemap-store-4.xml');
    check('sitemap-store-4.xml exists', existsSync(storeChunk4Path));
    if (existsSync(storeChunk4Path)) {
        const storeChunk4 = readFileSync(storeChunk4Path, 'utf8');
        assertValidXml('sitemap-store-4.xml', storeChunk4);
        const chunk4Count = Math.min(10_000, Math.max(0, seoCount - 30_000));
        check('store chunk 4 url count', (storeChunk4.match(/<loc>/g) || []).length === chunk4Count);
    }
}
if (seoCount > 40_000) {
    check('sitemap index references store chunk 5', sitemapIndex.includes('sitemap-store-5.xml'));
    const storeChunk5Path = join(root, 'public', 'sitemap-store-5.xml');
    check('sitemap-store-5.xml exists', existsSync(storeChunk5Path));
    if (existsSync(storeChunk5Path)) {
        const storeChunk5 = readFileSync(storeChunk5Path, 'utf8');
        assertValidXml('sitemap-store-5.xml', storeChunk5);
        const chunk5Count = Math.min(10_000, Math.max(0, seoCount - 40_000));
        check('store chunk 5 url count', (storeChunk5.match(/<loc>/g) || []).length === chunk5Count);
    }
}
if (seoCount > 50_000) {
    check('sitemap index references store chunk 6', sitemapIndex.includes('sitemap-store-6.xml'));
    const storeChunk6Path = join(root, 'public', 'sitemap-store-6.xml');
    check('sitemap-store-6.xml exists', existsSync(storeChunk6Path));
    if (existsSync(storeChunk6Path)) {
        const storeChunk6 = readFileSync(storeChunk6Path, 'utf8');
        assertValidXml('sitemap-store-6.xml', storeChunk6);
        const chunk6Count = Math.max(0, seoCount - 50_000);
        check('store chunk 6 url count', (storeChunk6.match(/<loc>/g) || []).length === chunk6Count);
    }
}

const coreSitemap = readFileSync(join(root, 'public', 'sitemap-core.xml'), 'utf8');
assertValidXml('sitemap-core.xml', coreSitemap);
check('core sitemap has home', coreSitemap.includes('<loc>https://www.thevesselcode.com/</loc>'));
check('core sitemap has toolkit', coreSitemap.includes('<loc>https://www.thevesselcode.com/toolkit</loc>'));
check('core sitemap has contact-us', coreSitemap.includes('<loc>https://www.thevesselcode.com/contact-us</loc>'));
check('core sitemap has services hub', coreSitemap.includes('<loc>https://www.thevesselcode.com/services</loc>'));
check('core sitemap has underwater services', coreSitemap.includes('<loc>https://www.thevesselcode.com/underwater-services</loc>'));
check(
    'core sitemap underwater services priority',
    coreSitemap.includes('<loc>https://www.thevesselcode.com/underwater-services</loc>')
        && coreSitemap.split('<loc>https://www.thevesselcode.com/underwater-services</loc>')[1]?.split('</url>')[0]?.includes('<priority>0.90</priority>'),
);
check('core sitemap no legacy ship-repair-korea url', !coreSitemap.includes('<loc>https://www.thevesselcode.com/ship-repair-korea</loc>'));
check('core sitemap has ship-repair-chandler-korea', coreSitemap.includes('<loc>https://www.thevesselcode.com/ship-repair-chandler-korea</loc>'));
check('core sitemap chandler hub priority', coreSitemap.includes('/ship-repair-chandler-korea</loc>') && coreSitemap.includes('<priority>0.9</priority>'));
check('core sitemap has sm', coreSitemap.includes('<loc>https://www.thevesselcode.com/sm</loc>'));
check(
    'core sitemap sm priority',
    (() => {
        const smBlock = coreSitemap.split('<loc>https://www.thevesselcode.com/sm</loc>')[1] || '';
        return smBlock.includes('<priority>1.0</priority>');
    })(),
);
check('core sitemap has insights', coreSitemap.includes('<loc>https://www.thevesselcode.com/insights</loc>'));
const MRO_HUB_PATHS = ['/mro/valves', '/mro/pipes-fittings', '/mro/bearings', '/mro/tools'];
MRO_HUB_PATHS.forEach((hubPath) => {
    check(`core sitemap has ${hubPath}`, coreSitemap.includes(`<loc>${CANONICAL_ORIGIN}${hubPath}</loc>`));
});

const storeChunk = readFileSync(join(root, 'public', 'sitemap-store-1.xml'), 'utf8');
assertValidXml('sitemap-store-1.xml', storeChunk);
const storeChunk2Path = join(root, 'public', 'sitemap-store-2.xml');
const storeChunk2 = existsSync(storeChunk2Path) ? readFileSync(storeChunk2Path, 'utf8') : '';
const storeChunk3Path = join(root, 'public', 'sitemap-store-3.xml');
const storeChunk3 = existsSync(storeChunk3Path) ? readFileSync(storeChunk3Path, 'utf8') : '';
const storeChunk4Path = join(root, 'public', 'sitemap-store-4.xml');
const storeChunk4 = existsSync(storeChunk4Path) ? readFileSync(storeChunk4Path, 'utf8') : '';
const storeChunk5Path = join(root, 'public', 'sitemap-store-5.xml');
const storeChunk5 = existsSync(storeChunk5Path) ? readFileSync(storeChunk5Path, 'utf8') : '';
let testCodeInSitemap = false;
for (let n = 1; n <= 20; n += 1) {
    const chunkPath = join(root, 'public', `sitemap-store-${n}.xml`);
    if (!existsSync(chunkPath)) break;
    const chunkXml = readFileSync(chunkPath, 'utf8');
    if (chunkXml.includes(`/store/${TEST_CODE}`)) {
        testCodeInSitemap = true;
        break;
    }
}
check('store sitemap includes test code', testCodeInSitemap);
check('store chunk uses www origin', storeChunk.includes('<loc>https://www.thevesselcode.com/store/'));
check('robots references www sitemap', readFileSync(join(root, 'public', 'robots.txt'), 'utf8').includes('Sitemap: https://www.thevesselcode.com/sitemap.xml'));
const robotsTxt = readFileSync(join(root, 'public', 'robots.txt'), 'utf8');
const storeChunks = (sitemapIndex.match(/sitemap-store-\d+\.xml/g) || []).filter((v, i, a) => a.indexOf(v) === i);
storeChunks.forEach((fileName) => {
  check(`robots allow ${fileName}`, robotsTxt.includes(`Allow: /${fileName}`));
  check(`robots sitemap ${fileName}`, robotsTxt.includes(`Sitemap: https://www.thevesselcode.com/${fileName}`));
});
check('robots references sitemap core', robotsTxt.includes('Sitemap: https://www.thevesselcode.com/sitemap-core.xml'));
check('robots sitemap count matches index and AI crawler group', (robotsTxt.match(/^Sitemap: /gm) || []).length === storeChunks.length + 3);
const aiCrawlers = [
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Google-Extended',
    'ClaudeBot',
    'Bingbot',
];
const aiCrawlerRules = robotsTxt.split('User-agent: OAI-SearchBot')[1] || '';
check(
    'robots explicitly allows AI search and assistant crawlers',
    robotsTxt.includes('User-agent: OAI-SearchBot')
        && aiCrawlers.slice(1).every((crawler) => aiCrawlerRules.includes(`User-agent: ${crawler}`))
        && aiCrawlerRules.includes('Allow: /')
        && aiCrawlerRules.includes('Sitemap: https://www.thevesselcode.com/sitemap.xml'),
);
const llmsPath = join(root, 'public', 'llms.txt');
check('public llms.txt exists', existsSync(llmsPath));
const llmsTxt = existsSync(llmsPath) ? readFileSync(llmsPath, 'utf8') : '';
check(
    'llms.txt lists core services and canonical URLs',
    [
        'https://www.thevesselcode.com/underwater-services',
        'https://www.thevesselcode.com/ship-repair-korea',
        'https://www.thevesselcode.com/china-port-services',
        'https://www.thevesselcode.com/toolkit',
        'https://www.thevesselcode.com/sm',
        'https://www.thevesselcode.com/store/{impa_code}',
        'SEAWARD COMMERCIAL DIVING CO., LTD.',
        '1st Class Chief Engineer',
        'Sea Chest Blanking',
        'Propeller Polishing',
        'info@thevesselcode.com',
    ].every((fact) => llmsTxt.includes(fact)),
);
check(
    'static build publishes llms.txt',
    readFileSync(join(root, 'scripts', 'vercel-static-build.mjs'), 'utf8').includes("'robots.txt', 'llms.txt', 'sitemap.xml'")
        && readFileSync(join(root, 'vercel.json'), 'utf8').includes('"source": "/llms.txt"')
        && readFileSync(join(root, 'vercel.json'), 'utf8').includes('sitemap|robots\\\\.txt|llms\\\\.txt'),
);

const GSC_HUB_CODES = [
    '812101', '614576', '231016', '790228', '790455', '232436', '611735',
    '790669', '617425', '331197', '591150', '190123', '614273',
];

const home = readFileSync(join(root, 'home', 'index.html'), 'utf8');
check('home high-intent impa grid', home.includes('class="high-intent-impa-grid"'));
check('home store spec index link', home.includes('<a href="/store/812101">Marine Store Spec Index (IMPA 812101)</a>'));
check('home ship repair korea pillar link', home.includes('href="/services#ship-repair-korea"') && home.includes('Ship Repair in Korea'));
check('home underwater services pillar link', home.includes('href="/underwater-services"'));
GSC_HUB_CODES.forEach((code) => {
    check(`home links /store/${code}`, home.includes(`href="/store/${code}"`));
});

const toolkit = readFileSync(join(root, 'toolkit.html'), 'utf8');
const catalog = readFileSync(join(root, 'impa', 'index.html'), 'utf8');
check('catalog high-intent impa grid', catalog.includes('class="high-intent-impa-grid"'));
GSC_HUB_CODES.forEach((code) => {
    check(`catalog links /store/${code}`, catalog.includes(`href="/store/${code}"`));
});
check(
    'toolkit has no catalog tab',
    !toolkit.includes('data-tool-tab="catalog"') && !toolkit.includes('data-tool-panel="catalog"'),
);
check('toolkit canonical', toolkit.includes('rel="canonical" href="https://www.thevesselcode.com/toolkit"'));
check('catalog ship repair korea pillar link', catalog.includes('href="/services#ship-repair-korea"') && catalog.includes('Ship Repair in Korea'));
check(
    'catalog industrial specs hub links',
    catalog.includes('href="/mro/valves"')
        && catalog.includes('href="/mro/pipes-fittings"')
        && catalog.includes('href="/mro/bearings"')
        && catalog.includes('href="/mro/tools"'),
);
check(
    'store page korea chandler hub footer link',
    html.includes('href="https://www.thevesselcode.com/ship-repair-chandler-korea"')
        && html.includes('Ship Chandler'),
);
check(
    'store page footer catalog bridge',
    html.includes('class="store-seo-footer-bridge"')
        && html.includes('href="https://www.thevesselcode.com/impa"')
        && html.includes('IMPA Catalog'),
);
check(
    'store page ship repair korea footer link',
    html.includes('href="https://www.thevesselcode.com/services#ship-repair-korea"')
        && html.includes('Ship Repair in Korea'),
);
check(
    'store page underwater services footer link',
    html.includes('href="https://www.thevesselcode.com/underwater-services"')
        && html.includes('Underwater Survey &amp; Hull Cleaning Korea (Busan · Ulsan · Yeosu)'),
);

const underwaterPage = readFileSync(join(root, 'underwater-services', 'index.html'), 'utf8');
const underwaterMirror = readFileSync(join(root, 'public', 'underwater-services', 'index.html'), 'utf8');
check('underwater page public mirror matches source', underwaterPage === underwaterMirror);
check(
    'underwater page metadata and canonical',
    underwaterPage.includes('<title>Underwater Survey, Hull Cleaning &amp; Underwater Inspection Korea | THE VESSEL CODE</title>')
        && underwaterPage.includes('name="description" content="24/7 Class-approved Underwater Survey (UWILD), Hull Cleaning, Underwater Inspection, and Propeller Polishing across Busan, Ulsan, and Yeosu.')
        && underwaterPage.includes('name="keywords"')
        && underwaterPage.includes('rel="canonical" href="https://www.thevesselcode.com/underwater-services"')
        && underwaterPage.includes('property="og:title"')
        && underwaterPage.includes('name="twitter:title"'),
);
check(
    'underwater hero photo gallery and assets',
    underwaterPage.includes("url('/assets/images/underwater/uwild-survey.jpg')")
        && underwaterPage.includes('linear-gradient(135deg, rgba(7, 19, 38, 0.86) 0%, rgba(12, 45, 72, 0.76) 100%)')
        && underwaterPage.includes('UWILD Class Survey &amp; CCTV Inspection')
        && underwaterPage.includes('Underwater Hull Biofouling Cleaning')
        && underwaterPage.includes('Propeller Polishing &amp; Stern Gear Care')
        && underwaterPage.includes('src="/assets/images/underwater/uwild-survey.jpg"')
        && underwaterPage.includes('src="/assets/images/underwater/hull-cleaning.jpg.webp"')
        && underwaterPage.includes('src="/assets/images/underwater/propeller-check.png"')
        && existsSync(join(root, 'public', 'assets', 'images', 'underwater', 'uwild-survey.jpg'))
        && existsSync(join(root, 'public', 'assets', 'images', 'underwater', 'hull-cleaning.jpg.webp'))
        && existsSync(join(root, 'public', 'assets', 'images', 'underwater', 'propeller-check.png'))
        && readFileSync(join(root, 'css', 'marketing-readability.css'), 'utf8').includes('grid-template-columns: repeat(3, minmax(0, 1fr))')
        && readFileSync(join(root, 'css', 'marketing-readability.css'), 'utf8').includes('aspect-ratio: 16 / 9'),
);
check(
    'underwater quick RFQ form and delivery path',
    underwaterPage.includes('Get Fast Berth / Anchorage Diving Quote (Busan · Ulsan · Yeosu)')
        && ['Busan', 'Ulsan / Onsan', 'Yeosu / Gwangyang', 'Other Korea Port']
            .every((port) => underwaterPage.includes(`<option>${port}</option>`))
        && ['UWILD Class Survey', 'Hull Cleaning', 'Propeller Polishing', 'Underwater CCTV Inspection', 'Sea Chest / Afloat Repair']
            .every((scope) => underwaterPage.includes(`<option>${scope}</option>`))
        && underwaterPage.includes('name="vesselEta"')
        && underwaterPage.includes('name="contactMethod"')
        && underwaterPage.includes("fetch('/api/contact'")
        && underwaterPage.includes("inquiry: 'diving'")
        && underwaterPage.includes('Send via WhatsApp')
        && underwaterPage.includes('uw-quick-rfq-status is-success'),
);
check(
    'underwater quick RFQ allows email or WhatsApp contact',
    readFileSync(join(root, 'api', 'contact.js'), 'utf8').includes("body.inquiry === 'diving'")
        && readFileSync(join(root, 'api', 'contact.js'), 'utf8').includes('body.contactMethod')
        && readFileSync(join(root, 'api', 'contact.js'), 'utf8').includes('reply_to: isValidEmail(body.email) ? body.email : undefined')
        && readFileSync(join(root, 'api', '_lib', 'contactNotify.js'), 'utf8').includes('Preferred contact'),
);
check(
    'underwater dark section heading contrast guardrail',
    readFileSync(join(root, 'css', 'marketing-readability.css'), 'utf8')
        .includes('.uw-page .uw-section h2')
        && readFileSync(join(root, 'css', 'marketing-readability.css'), 'utf8')
            .includes('color: #ffffff !important;'),
);
check(
    'underwater page technical and port tables',
    underwaterPage.includes('Underwater Technical Scope &amp; Class Compliance')
        && underwaterPage.includes('IACS class attendance coordination')
        && underwaterPage.includes('Rupert Scale Grade A/B')
        && underwaterPage.includes('South Korea Port Coverage &amp; Mobilization')
        && underwaterPage.includes('SEAWARD COMMERCIAL DIVING CO., LTD.'),
);
const underwaterJsonLd = [...underwaterPage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]));
const underwaterServiceSchema = underwaterJsonLd.find((schema) => schema['@type'] === 'Service');
const underwaterFaqSchema = underwaterJsonLd.find((schema) => schema['@type'] === 'FAQPage');
check(
    'underwater Service JSON-LD',
    underwaterServiceSchema?.provider?.name === 'THE VESSEL CODE'
        && underwaterServiceSchema?.additionalProperty?.value === 'SEAWARD COMMERCIAL DIVING CO., LTD.'
        && ['Underwater Survey', 'Hull Cleaning', 'Underwater Inspection', 'Underwater Cleaning', 'UWILD Survey', 'Propeller Polishing']
            .every((service) => underwaterServiceSchema.serviceType?.includes(service))
        && ['Busan', 'Ulsan', 'Yeosu', 'Gwangyang', 'South Korea']
            .every((area) => underwaterServiceSchema.areaServed?.includes(area)),
);
const faqQuestions = [
    'How do I arrange a Class-approved underwater survey (UWILD) in Busan, Ulsan, or Yeosu?',
    'What are the benefits and methods of underwater hull cleaning and propeller polishing in South Korea?',
    'Can underwater inspection and CCTV reporting be completed during short cargo operations or anchorage calls?',
    'Who executes the commercial diving operations for THE VESSEL CODE in Korean ports?',
    'Can underwater cleaning or inspection be bundled with IMPA marine stores and ship repair?',
    'What vessel data is required to get a fast quote for underwater cleaning or inspection?',
];
check(
    'underwater FAQPage JSON-LD and semantic FAQ',
    underwaterFaqSchema?.mainEntity?.length === 6
        && faqQuestions.every((question) => underwaterFaqSchema.mainEntity.some((faq) => faq.name === question)
            && underwaterPage.includes(`<summary>${question}</summary>`)
            && underwaterPage.includes(underwaterFaqSchema.mainEntity.find((faq) => faq.name === question).acceptedAnswer.text)),
);
check(
    'underwater quote CTA and route registration',
    underwaterPage.includes('href="/contact-us?inquiry=diving"')
        && readFileSync(join(root, 'vercel.json'), 'utf8').includes('"/underwater-services"')
        && readFileSync(join(root, 'scripts', 'generate-hosting-routes.mjs'), 'utf8').includes('/underwater-services /underwater-services/index.html 200'),
);
check(
    'shared marketing footer links underwater services',
    readFileSync(join(root, 'js', 'marketing-shell.js'), 'utf8').includes("{ href: '/underwater-services', i18n: 'nav.underwater' }")
        && readFileSync(join(root, 'js', 'marketing-i18n.js'), 'utf8').includes("'nav.underwater'"),
);
check(
    'diving inquiry contact prefill',
    readFileSync(join(root, 'js', 'about-contact.js'), 'utf8').includes("inquiry === 'diving'")
        && readFileSync(join(root, 'js', 'about-contact.js'), 'utf8').includes('Requesting Underwater Survey / Hull Cleaning / Underwater Inspection quote (TVC & Seaward Commercial Diving). Port: [Busan / Ulsan / Yeosu], ETA: [ ], Vessel Name / IMO: '),
);
check(
    'Bluehost about-contact redirect preserves query and hash',
    readFileSync(join(root, 'bluehost', 'about-contact', 'index.html'), 'utf8')
        .includes('window.location.search}${window.location.hash}'),
);

const servicesPage = readFileSync(join(root, 'services', 'index.html'), 'utf8');
check('services page ship repair section', servicesPage.includes('id="ship-repair-korea"') && servicesPage.includes('Turnkey Ship Repair &amp; Technical Husbandry in South Korea'));
check('services page meta description ship repair', servicesPage.includes('24/7 ship repair in Korea'));
check('services page port table', servicesPage.includes('srk-port-table') && servicesPage.includes('Busan') && servicesPage.includes('Yeosu'));
check('services page underwater cross-link', servicesPage.includes('href="/underwater-services"'));
check('services page json-ld professional service', servicesPage.includes('"@type": "ProfessionalService"'));
check('services page nationwide banner', servicesPage.includes('srk-nationwide-banner') && servicesPage.includes('/ship-repair-chandler-korea'));
check('services page superintendent cards', servicesPage.includes('id="superintendent-offerings"') && servicesPage.includes('TVC-SM Fleet Integration'));
const shipRepairRedirect = readFileSync(join(root, 'ship-repair-korea', 'index.html'), 'utf8');
check('ship repair korea redirect stub', shipRepairRedirect.includes('/services') && shipRepairRedirect.includes('#ship-repair-korea'));
check('ship repair korea redirect stub underwater link', shipRepairRedirect.includes('href="/underwater-services"'));

const srckPage = readFileSync(join(root, 'ship-repair-chandler-korea', 'index.html'), 'utf8');
check('ship repair/chandler hub links underwater services', srckPage.includes('href="/underwater-services"'));
check('korea chandler hub title', srckPage.includes('Ship Repair &amp; Ship Chandler in Korea'));
check('korea chandler hub h1', srckPage.includes('Ship Repair, Ship Chandler &amp; Technical Supply Across South Korea'));
check('korea chandler hub 8 ports table', srckPage.includes('Pohang') && srckPage.includes('Donghae') && srckPage.includes('srk-port-table--nationwide'));
check('korea chandler hub json-ld wholesale store', srckPage.includes('"@type": "WholesaleStore"'));
check('korea chandler hub ship store keywords', srckPage.includes('ship store') && srckPage.includes('ship\'s store'));

HUB_CODES.forEach((code) => {
    const hubItem = impaSeo.getItemByCode(code);
    check(`hub code in seo index ${code}`, !!hubItem?.name, hubItem?.name || 'missing');
});

const failed = results.filter((r) => !r.ok);
if (failed.length) {
    console.error('\nSEO sitemap tests FAILED:', failed.map((f) => f.name).join(', '));
    process.exit(1);
}
console.log('\nSEO sitemap tests passed.');
