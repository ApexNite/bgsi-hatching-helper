import { expect, test } from '@playwright/test';

test('filters pet rows independently, restores aggregates, and survives reload', async ({
	page
}) => {
	await page.clock.setFixedTime(new Date('2026-11-02T12:00:00Z'));
	await page.goto('/');
	await page.locator('#egg').click();
	await page.getByRole('option', { name: 'Void Egg', exact: true }).click();

	const table = page.getByRole('table', { name: 'Pet Chances' });
	const badges = (rarity: string) => table.locator(`tbody .pet-rarity-badge--${rarity}`);
	const trigger = page.getByRole('button', { name: 'Pet table filters' });
	const dialog = page.getByRole('dialog', { name: 'Pet table filters' });
	const nonSpecial = dialog.getByRole('button', { name: 'Hide non-special pets' });
	const legendary = dialog.getByRole('button', { name: 'Hide legendary pets' });
	const superToggle = page.getByRole('button', { name: 'Super Legendary', exact: true });

	await expect(badges('common')).not.toHaveCount(0);
	await expect(badges('unique')).not.toHaveCount(0);
	await expect(badges('epic')).not.toHaveCount(0);
	await expect(table.getByText('NULLVoid', { exact: true })).toBeVisible();
	await expect(table.getByText('Dark Phoenix', { exact: true })).toBeVisible();

	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await page.getByRole('button', { name: 'Any Legendary', exact: true }).click();
	await page.keyboard.press('Escape');
	const aggregate = table.getByRole('row').filter({ hasText: 'Any Legendary' });
	await expect(aggregate).toBeVisible();
	const aggregateText = await aggregate.innerText();

	await trigger.click();
	await expect(nonSpecial).toHaveAttribute('aria-pressed', 'false');
	await expect(legendary).toHaveAttribute('aria-pressed', 'false');
	await nonSpecial.click();
	await expect(badges('common')).toHaveCount(0);
	await expect(badges('unique')).toHaveCount(0);
	await expect(badges('epic')).toHaveCount(0);
	await expect(table.getByText('NULLVoid', { exact: true })).toBeVisible();
	await expect(table.getByText('Dark Phoenix', { exact: true })).toBeVisible();
	await expect(aggregate).toHaveText(aggregateText);
	await legendary.click();
	await expect(table.getByText('NULLVoid', { exact: true })).toHaveCount(0);
	await expect(aggregate).toHaveCount(0);
	await page.keyboard.press('Escape');

	await superToggle.click();
	await expect(table.getByText('NULLVoid', { exact: true })).toBeVisible();
	await expect(table.getByText('Dark Phoenix', { exact: true })).toHaveCount(0);
	await expect(aggregate).toHaveCount(0);

	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(entry) => entry.name === 'bgsi-hatching-helper-settings'
			);
			const settings = cookie && JSON.parse(decodeURIComponent(cookie.value)).settings;
			return [settings?.hideNonSpecialPets, settings?.hideLegendaryPets, settings?.petAggregates];
		})
		.toEqual([true, true, ['legendary']]);
	await page.reload();
	await expect(table.getByText('NULLVoid', { exact: true })).toBeVisible();
	await expect(badges('common')).toHaveCount(0);
	await expect(badges('epic')).toHaveCount(0);
	await expect(aggregate).toHaveCount(0);
	await trigger.click();
	await expect(nonSpecial).toHaveAttribute('aria-pressed', 'true');
	await expect(legendary).toHaveAttribute('aria-pressed', 'true');
	await legendary.click();
	await expect(legendary).toHaveAttribute('aria-pressed', 'false');
	await expect(nonSpecial).toHaveAttribute('aria-pressed', 'true');
	await expect(table.getByText('Dark Phoenix', { exact: true })).toBeVisible();
	await expect(aggregate).toBeVisible();
	await expect(badges('epic')).toHaveCount(0);
	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(entry) => entry.name === 'bgsi-hatching-helper-settings'
			);
			const settings = cookie && JSON.parse(decodeURIComponent(cookie.value)).settings;
			return [settings?.hideNonSpecialPets, settings?.hideLegendaryPets];
		})
		.toEqual([true, false]);
	await page.reload();
	await expect(aggregate).toBeVisible();
	await expect(badges('epic')).toHaveCount(0);
	await trigger.click();
	await expect(nonSpecial).toHaveAttribute('aria-pressed', 'true');
	await expect(legendary).toHaveAttribute('aria-pressed', 'false');
	await nonSpecial.click();
	await expect(nonSpecial).toHaveAttribute('aria-pressed', 'false');
	await expect(badges('common')).not.toHaveCount(0);
	await expect(badges('epic')).not.toHaveCount(0);
	await page.keyboard.press('Escape');

	await page.locator('#egg').click();
	await page.getByRole('option', { name: 'Hollygala Egg', exact: true }).click();
	await expect(badges('rare')).not.toHaveCount(0);
	await expect(badges('secret')).not.toHaveCount(0);
	await trigger.click();
	await nonSpecial.click();
	await expect(badges('rare')).toHaveCount(0);
	await expect(badges('epic')).toHaveCount(0);
	await expect(badges('secret')).not.toHaveCount(0);
});
