import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

type CatalogPet = { id: string; name: string };
type PetStats = { id: string; stats: { Bubbles?: number } };

const catalogPets = JSON.parse(
	readFileSync(new URL('../../lib/assets/data/pets.json', import.meta.url), 'utf8')
) as CatalogPet[];
const petStats = JSON.parse(
	readFileSync(new URL('../../lib/assets/data/pet-stats.json', import.meta.url), 'utf8')
) as PetStats[];
const petWithBubbles = petStats.find((pet) => (pet.stats.Bubbles ?? 0) > 0);
const petName = petWithBubbles && catalogPets.find((pet) => pet.id === petWithBubbles.id)?.name;
if (!petName) throw new Error('No catalog pet with positive Bubble stats is available');

test('can load and manage a team in memory when preferences cannot be saved', async ({ page }) => {
	await page.addInitScript(() => {
		const setItem = Storage.prototype.setItem;
		Storage.prototype.setItem = function (key, value) {
			if (this === localStorage) throw new DOMException('Storage full', 'QuotaExceededError');
			setItem.call(this, key, value);
		};
	});
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'TeamTest' },
				inventory: {
					data: {
						Pets: [{ Id: 'one', Name: petName, Shiny: true, Mythic: true, XL: true, Super: true }],
						Teams: [{ Pets: ['one'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await expect(page.getByRole('status').filter({ hasText: /settings.*saved/i })).toBeVisible();
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();

	const items = page.locator('[data-slot="item"]');
	await expect(items).toHaveCount(1);
	await expect(items.locator('[data-slot="item-title"]')).toHaveText(
		`Shiny Mythic XL Super ${petName}`
	);

	await page.getByRole('button', { name: `Lock ${petName} for Bubbles` }).click();
	await expect(page.getByRole('button', { name: `Unlock ${petName} for Bubbles` })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await page.getByRole('button', { name: `Unlock ${petName} for Bubbles` }).click();
	await page.getByRole('button', { name: `Ignore ${petName} for Bubbles` }).press('Enter');
	await expect(items).toHaveCount(0);
	await expect(page.getByText('None of your pets have this stat.')).toHaveCount(0);
	const reset = page.getByRole('button', { name: 'Reset ignored pets' });
	await expect(reset).toBeFocused();
	await reset.click();
	await expect(items).toHaveCount(1);
});

test('does not overwrite unreadable saved preferences', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('team-calculator', 'unreadable'));
	await page.goto('/team-calculator');
	await expect(page.getByRole('status').filter({ hasText: /settings/i })).toBeVisible();
	await page.locator('#account-0').fill('42');
	expect(await page.evaluate(() => localStorage.getItem('team-calculator'))).toBe('unreadable');
});
