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

test('manual inputs only keep positive whole numbers', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();

	const luck = page.locator('#luck');
	await luck.fill('12.5');
	await expect(luck).toHaveValue('12');
	await luck.fill('-1');
	await expect(luck).toHaveValue('');
	const secretLuck = page.locator('#secretLuck');
	await secretLuck.fill('0');
	await expect(secretLuck).toHaveValue('');
	await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();
});

test('current stats view cannot be deselected', async ({ page }) => {
	await page.goto('/');
	const real = page.getByRole('radio', { name: 'Real' });
	await real.click();
	await expect(real).toBeChecked();
	await page.getByRole('radio', { name: 'Debug' }).click();
	await page.getByRole('radio', { name: 'Debug' }).click();
	await expect(page.getByRole('radio', { name: 'Debug' })).toBeChecked();
});
