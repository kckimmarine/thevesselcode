const { test, expect } = require('@playwright/test');

const copy = {
    en: {
        subtitle: 'The Open Maritime Hub for Global Shipping & Port Operations',
        placeholder: 'Ask anything about ships',
        button: 'Ask AI / Search',
    },
    ko: {
        subtitle: '전 세계 해운·항만 실무자를 위한 열린 엔지니어링 허브',
        placeholder: '선박에 관한 모든 것을 질문하세요',
        button: '해결책 찾기 (Ask AI)',
    },
};

for (const width of [390, 768, 1280]) {
    test(`home hero copy and language toggle at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/home/index.html', { waitUntil: 'domcontentloaded' });
        const stage = page.locator('.home-hero-ocean-stage');
        const form = stage.locator('#homeHeroSearchForm');
        const input = form.locator('#homeHeroSearchInput');
        const button = form.locator('button[type="submit"]');
        await expect(stage.locator('a')).toHaveCount(0);
        await expect(page.locator('#homeHeroSearchForm')).toHaveCount(1);
        await expect(stage.locator('.home-hero-description')).toHaveCount(0);
        await expect(page.locator('.home-hero-intelligence-panel, .home-featured-suite-wrap, .home-convert-section, .home-impa-strip-section, #mktIntelHub')).toHaveCount(0);
        await expect(page.locator('#marketing-footer')).toBeVisible();
        await expect(page.locator('#homeHeroSearchMount')).toBeEmpty();

        for (const lang of ['en', 'ko', 'en']) {
            await page.locator(`.mkt-lang-btn[data-lang="${lang}"]`).click();
            await expect(stage.locator('h1')).toHaveText('THE VESSEL CODE');
            await expect(stage.locator('.home-hero-subhead')).toHaveText(copy[lang].subtitle);
            await expect(input).toHaveAttribute('placeholder', new RegExp(copy[lang].placeholder));
            await expect(button).toHaveText(copy[lang].button);
            await expect(input).toBeVisible();
            await expect(button).toBeVisible();
            const dimensions = await form.evaluate((el) => {
                const bounds = el.getBoundingClientRect();
                const stageBounds = el.closest('.home-hero-ocean-stage').getBoundingClientRect();
                const subtitle = el.parentElement.querySelector('.home-hero-subhead').getBoundingClientRect();
                return {
                    inStage: bounds.top >= stageBounds.top && bounds.bottom <= stageBounds.bottom
                        && bounds.left >= stageBounds.left && bounds.right <= stageBounds.right,
                    belowSubtitle: bounds.top >= subtitle.bottom,
                };
            });
            expect(dimensions.inStage).toBe(true);
            expect(dimensions.belowSubtitle).toBe(true);
        }
    });
}

test('hero search displays results below the hero', async ({ page }) => {
    await page.route('**/api/search?**', (route) => route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ items: [], fallback: true }),
    }));
    await page.goto('/home/index.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#homeHeroSearchInput').fill('IMPA 791801');
    await page.locator('#homeHeroSearchForm button[type="submit"]').click();
    const results = page.locator('#homeHeroSearchMount #tvcSearchResultsPanel');
    await expect(results).toBeVisible();
    await expect(results.locator('.tvc-search-results__title')).toHaveText('IMPA 791801');
});
