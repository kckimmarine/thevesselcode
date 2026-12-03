#!/usr/bin/env node
/** Validate fetch-market-feed output schema and build-safe runner. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildBunkerQuotesFromMarine, estimateMissingBunkerQuotes, fetchEnergyBenchmarks } from './lib/live-market-sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public/data/market-feed.json');
const HUBS = ['Singapore', 'Rotterdam', 'Busan', 'Houston'];
const GRADES = ['VLSFO', 'LSMGO', 'HSFO380'];

function assertFeedShape(feed) {
    assert.ok(feed.meta?.benchmarkAsOf, 'meta.benchmarkAsOf');
    assert.ok(feed.meta?.updatedLabelEn, 'meta.updatedLabelEn');
    assert.equal(feed.bunker?.hubs?.length, 4, 'bunker hubs');
    assert.ok(feed.bunker?.quotes?.length >= 9, 'bunker quotes (live marine + optional Busan via API key)');
    for (const q of feed.bunker.quotes) {
        assert.ok(HUBS.includes(q.port), `port ${q.port}`);
        assert.ok(GRADES.includes(q.gradeKey), `grade ${q.gradeKey}`);
        assert.ok(Number.isFinite(q.priceUsdMt), 'priceUsdMt');
    }
    for (const key of ['bdi', 'bdti', 'bcti']) {
        assert.ok(feed.indices?.[key]?.value != null, `indices.${key}.value`);
    }
    assert.ok(Array.isArray(feed.news), 'news array');
}

const prior = { port: 'Singapore', gradeKey: 'VLSFO', priceUsdMt: 800, asOf: '2026-12-01T10:00:00Z', provider: 'OilPriceAPI' };
const marine = (price, date) => [{ port_code: 'SGSIN', fuels: [{ fuel_type: 'VLSFO', price, as_of: date }] }];
const first = buildBunkerQuotesFromMarine(marine(810, '2026-12-02T10:00:00Z'), [prior]).quotes[0];
assert.equal(first.deltaPct, 1.25);
const repeat = buildBunkerQuotesFromMarine(marine(810, '2026-12-02T11:00:00Z'), [first]).quotes[0];
assert.equal(repeat.deltaPct, 1.25);
assert.equal(buildBunkerQuotesFromMarine(marine(790, '2026-12-01T10:00:00Z'), [repeat]).quotes.length, 0);
assert.equal(buildBunkerQuotesFromMarine(marine(790, '2026-12-02T09:00:00Z'), [repeat]).quotes.length, 0);
assert.equal(buildBunkerQuotesFromMarine(marine(810, '2026-12-02T10:00:00Z'), []).quotes[0].deltaPct, null);
assert.equal(buildBunkerQuotesFromMarine(marine(810, ''), []).quotes.length, 0);

const realFetch = globalThis.fetch;
globalThis.fetch = async () => ({ ok: true, json: async () => ({
    chart: { result: [{ timestamp: [1796169600, 1796256000], indicators: { quote: [{ close: [100, 102] }] } }] },
}) });
const { benchmarks } = await fetchEnergyBenchmarks();
globalThis.fetch = realFetch;
const bunker = { basePricesUsdMt: { Busan: { VLSFO: 500 } } };
const estimate = estimateMissingBunkerQuotes(benchmarks, [], bunker).find((q) => q.port === 'Busan');
assert.equal(estimate.priceUsdMt, 510);
assert.equal(estimate.deltaPct, 2);
assert.equal(estimate.indicative, true);
assert.equal(estimateMissingBunkerQuotes(benchmarks, [estimate], bunker).find((q) => q.port === 'Busan').priceUsdMt, 510);

const files = [OUT, join(ROOT, 'data/market-feed.json')];
const saved = files.map((file) => existsSync(file) ? readFileSync(file) : null);
try {
    const offline = spawnSync('node', ['scripts/fetch-market-feed.mjs', '--offline'], {
        cwd: ROOT, stdio: 'inherit',
    });
    assert.equal(offline.status, 0, 'fetch --offline exit 0');
    assert.ok(existsSync(OUT), 'public/data/market-feed.json exists');
    const feed = JSON.parse(readFileSync(OUT, 'utf8'));
    assertFeedShape(feed);
    if (saved[0]) {
        const cached = JSON.parse(saved[0].toString());
        assert.deepEqual(feed.bunker.quotes, cached.bunker.quotes);
        assert.equal(feed.meta.updatedAt, cached.meta.updatedAt);
        assert.equal(feed.meta.benchmarkAsOf, cached.meta.benchmarkAsOf);
    }

    const buildSafe = spawnSync('node', ['scripts/fetch-market-feed.mjs', '--build', '--offline'], {
        cwd: ROOT, stdio: 'inherit',
    });
    assert.equal(buildSafe.status, 0, 'fetch --build --offline exit 0');

    const fixture = JSON.parse(readFileSync(OUT, 'utf8'));
    fixture.bunker.quotes = HUBS.flatMap((port) => fixture.bunker.grades.map((grade) => ({
        port, gradeKey: grade.key, gradeLabel: grade.label, fuel: grade.fuel,
        defaultDensity: grade.defaultDensity, priceUsdMt: 800, deltaPct: null,
        asOf: '2099-12-02T10:00:00Z', provider: 'OilPriceAPI',
    })));
    writeFileSync(OUT, JSON.stringify(fixture));
    const mockRun = `
        globalThis.fetch = async (url) => {
            if (url.includes('marine-fuels/latest')) {
                return { ok: true, json: async () => ({ status: 'success', data: { prices:
                    ['SGSIN', 'NLRTM', 'USHOU'].map((port_code) => ({ port_code, fuels:
                        ['VLSFO', 'MGO_05S', 'HFO_380'].map((fuel_type) => ({
                            fuel_type, price: 900, as_of: '2099-12-03T10:00:00Z'
                        }))
                    }))
                } }) };
            }
            if (url.includes('finance.yahoo.com')) {
                if (process.env.MOCK_ENERGY_FAILURE) throw new Error('timeout');
                return { ok: true, json: async () => ({ chart: { result: [{
                    timestamp: [Date.parse('2099-12-02T10:00:00Z') / 1000, Date.parse('2099-12-03T10:00:00Z') / 1000],
                    indicators: { quote: [{ close: [100, 102] }] }
                }] } }) };
            }
            return { ok: true, text: async () => '<rss></rss>' };
        };
        await import('./scripts/fetch-market-feed.mjs');
    `;
    const runMock = (env = {}) => spawnSync('node', ['--input-type=module', '-e', mockRun], {
        cwd: ROOT, stdio: 'inherit',
        env: { ...process.env, OILPRICE_API_KEY: '', OILPRICEAPI_KEY: '', SKIP_MARKET_FETCH: '', ...env },
    });
    assert.equal(runMock().status, 0, 'mock live fetch');
    const liveFeed = JSON.parse(readFileSync(OUT, 'utf8'));
    assert.ok(liveFeed.meta.updatedAt);
    assert.equal(liveFeed.bunker.quotes.length, 12);
    assert.ok(liveFeed.bunker.quotes.find((q) => q.port === 'Singapore' && q.gradeKey === 'VLSFO').deltaPct > 0);
    const busan = liveFeed.bunker.quotes.filter((q) => q.port === 'Busan');
    assert.equal(busan.length, 3);
    assert.ok(busan.every((q) => q.indicative && q.deltaPct === 2));
    assert.equal(runMock({ MOCK_ENERGY_FAILURE: '1' }).status, 0, 'mock benchmark timeout');
    const cachedFeed = JSON.parse(readFileSync(OUT, 'utf8'));
    assert.deepEqual(cachedFeed.bunker.quotes.filter((q) => q.port === 'Busan'), busan);
    assert.ok(cachedFeed.meta.marketErrors.some((error) => error.includes('timeout')));
} finally {
    files.forEach((file, i) => {
        if (saved[i]) writeFileSync(file, saved[i]);
        else if (existsSync(file)) unlinkSync(file);
    });
}

console.log('OK market-feed-fetch schema');
