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

test('loads an inventory and locks a catalog pet for Bubbles', async ({ page }) => {
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'TeamTest' },
				inventory: {
					data: {
						Pets: [{ Id: 'one', Name: petName }],
						Teams: [{ Pets: ['one'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();

	const items = page.locator('[data-slot="item"]');
	await expect(items).toHaveCount(1);
	await expect(items.locator('[data-slot="item-title"]')).toHaveText(petName);

	await page.getByRole('button', { name: `Lock ${petName} for Bubbles` }).click();
	await expect(page.getByRole('button', { name: `Unlock ${petName} for Bubbles` })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
});
