const { test, expect } = require('@playwright/test');

const copy = {
    en: {
        subtitle: 'The Open Maritime Hub for Global Shipping & Port Operations',
        description: 'Instant access to 53,000+ IMPA specifications, marine engineering calculators, South Korea turnkey port & underwater services, and TVC-SM fleet software—built for seafarers, superintendents, owners, and suppliers.',
    },
    ko: {
        subtitle: '전 세계 해운·항만 실무자를 위한 열린 엔지니어링 허브',
        description: '53,000여 개 IMPA 표준 규격과 공학 계산기, 한국 주요 항만 턴키 기술·수중 다이버 지원, 그리고 TVC-SM 선박관리 플랫폼까지—선원·공무감독·선주·공급사를 하나로 연결합니다.',
    },
};

for (const width of [390, 768, 1280]) {
    test(`home hero copy and language toggle at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/home/index.html', { waitUntil: 'domcontentloaded' });
        const stage = page.locator('.home-hero-ocean-stage');
        const description = stage.locator('.home-hero-description');
        await expect(stage.locator('a')).toHaveCount(0);

        for (const lang of ['en', 'ko', 'en']) {
            await page.locator(`.mkt-lang-btn[data-lang="${lang}"]`).click();
            await expect(stage.locator('h1')).toHaveText('THE VESSEL CODE');
            await expect(stage.locator('.home-hero-subhead')).toHaveText(copy[lang].subtitle);
            await expect(description).toHaveText(copy[lang].description);
            await expect(description).toHaveCSS('color', 'rgb(241, 245, 249)');
            const dimensions = await description.evaluate((el) => {
                const bounds = el.getBoundingClientRect();
                const stageBounds = el.closest('.home-hero-ocean-stage').getBoundingClientRect();
                return {
                    height: bounds.height,
                    lineHeight: parseFloat(getComputedStyle(el).lineHeight),
                    scrollHeight: el.scrollHeight,
                    inStage: bounds.top >= stageBounds.top && bounds.bottom <= stageBounds.bottom,
                };
            });
            expect(dimensions.scrollHeight).toBeLessThanOrEqual(Math.ceil(dimensions.height) + 1);
            expect(dimensions.inStage).toBe(true);
            if (width === 1280 && lang === 'en') {
                expect(dimensions.height / dimensions.lineHeight).toBeLessThanOrEqual(2.1);
            }
        }
    });
}
