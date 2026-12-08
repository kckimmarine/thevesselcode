const { test, expect } = require('@playwright/test');

const labels = {
    en: ['Ship Repair', 'Underwater Services', 'TVC-SM Fleet Management', 'Korea Port & Global Hubs'],
    ko: ['선박 수리', '수중 서비스', 'TVC-SM 선박 관리', '한국 항만·글로벌 허브'],
};
const hrefs = ['/services#ship-repair-korea', '/underwater-services', '/sm', '/services/korea-ports-hub'];

for (const [layout, width] of [['desktop', 1280], ['mobile', 390]]) {
    test(`services navigation in both languages on ${layout}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/home/index.html', { waitUntil: 'domcontentloaded' });
        const toggle = page.locator('.mkt-nav-dropdown-toggle');
        const submenu = page.locator('#mktServicesSubnav');
        const links = submenu.locator('a');

        for (const lang of ['en', 'ko']) {
            await page.locator(`.mkt-lang-btn[data-lang="${lang}"]`).click();
            if (layout === 'mobile') await page.locator('#mktNavToggle').click();
            await toggle.click();
            await expect(toggle).toHaveAttribute('aria-expanded', 'true');
            await expect(submenu).toBeVisible();
            await expect(links).toHaveText(labels[lang]);
            await expect(links).toHaveCount(4);
            for (let i = 0; i < hrefs.length; i++) {
                await expect(links.nth(i)).toHaveAttribute('href', hrefs[i]);
            }
            await toggle.click();
            if (layout === 'mobile') await page.locator('#mktNavToggle').click();
        }
    });
}
