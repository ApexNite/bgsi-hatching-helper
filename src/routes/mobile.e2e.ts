import { expect, test } from '@playwright/test';

test('floating button scrolls to the results and hides there', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto('/');

	const jump = page.getByRole('button', { name: 'Jump to results' });
	await expect(jump).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	await jump.click();
	const results = page.getByRole('heading', { name: 'Pet Chances', exact: true });
	await expect(results).toBeInViewport();
	await expect(results).toBeFocused();
	await expect(jump).toBeHidden();
});

test('mobile navigation reaches each page', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto('/');

	await page.getByRole('link', { name: 'Team Calculator' }).click();
	await expect(page).toHaveURL(/\/team-calculator$/);
	await expect(page).toHaveTitle(/Team Calculator/);
	await page.getByRole('link', { name: 'Macro', exact: true }).click();
	await expect(page).toHaveURL(/\/macro$/);
	await page.getByRole('link', { name: 'Hatching Calculator' }).click();
	await expect(page).toHaveURL(/\/$/);
});
