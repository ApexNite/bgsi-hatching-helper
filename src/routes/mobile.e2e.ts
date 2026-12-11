import { expect, test } from '@playwright/test';

test('mobile navigation reaches each page', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto('/');

	await page.getByRole('link', { name: 'Team Calculator' }).click();
	await expect(page).toHaveURL(/\/team-calculator$/);
	await page.getByRole('link', { name: 'Macro', exact: true }).click();
	await expect(page).toHaveURL(/\/macro$/);
	await page.getByRole('link', { name: 'Hatching Calculator' }).click();
	await expect(page).toHaveURL(/\/$/);
});
