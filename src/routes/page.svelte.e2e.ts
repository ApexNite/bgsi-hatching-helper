import { expect, test, type Locator } from '@playwright/test';

test('selecting an egg persists across reload', async ({ page }) => {
	await page.goto('/');
	const egg = page.locator('#egg');
	const currentEgg = (await egg.innerText()).trim();
	await egg.click();

	let nextEgg: Locator | undefined;
	let eggName: string | undefined;
	for (const option of await page.getByRole('option').all()) {
		const name = (await option.innerText()).trim();
		if (name && name !== currentEgg) {
			nextEgg = option;
			eggName = name;
			break;
		}
	}
	expect(nextEgg, 'egg selector should offer a different egg').toBeDefined();
	const selectedEggName = eggName!;
	await nextEgg!.click();
	await expect(page.locator('#egg')).toContainText(selectedEggName);
	await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();

	await page.reload();
	await expect(page.locator('#egg')).toContainText(selectedEggName);
	await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();
});

test('invalid manual input is marked and hides results until corrected', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();

	const luck = page.locator('#luck');
	await luck.fill('-1');
	await expect(luck).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('table', { name: 'Pet Chances' })).toHaveCount(0);

	await luck.fill('0');
	await expect(luck).toHaveAttribute('aria-invalid', 'false');
	await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();
});
