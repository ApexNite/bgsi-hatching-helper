import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'vite';
import type { Engine, PetResult } from '../lib/calc/index.js';
import type * as Settings from '../lib/settings/hatch-settings.js';
import type * as ChanceFormat from '../lib/chance-format.js';

let engine: Engine;
let defaultSettings: typeof Settings.defaultSettings;
let toSelection: typeof Settings.toSelection;
let formatChance: typeof ChanceFormat.formatChance;
const day = new Date('2026-11-02T12:00:00Z');

async function clearBounty(page: Page) {
	const trigger = page.locator('#bounty');
	const selected = (await trigger.innerText()).trim();
	if (selected === 'None') return;
	await trigger.click();
	await expect(page.getByRole('option', { name: 'None', exact: true })).toHaveCount(0);
	await page.getByRole('option', { name: selected, exact: true }).click();
	await expect(trigger).toContainText('None');
}

test.beforeAll(async () => {
	test.setTimeout(120_000);
	const vite = await createServer({ configFile: false, server: { middlewareMode: true } });
	try {
		engine = (await vite.ssrLoadModule('/src/lib/calc/index.ts')).getEngine();
		({ defaultSettings, toSelection } = await vite.ssrLoadModule(
			'/src/lib/settings/hatch-settings.ts'
		));
		({ formatChance } = await vite.ssrLoadModule('/src/lib/chance-format.ts'));
	} finally {
		await vite.close();
	}
});

test('aggregate controls display correct sums, suppress duplicate tiers, and persist', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	settings.egg = 'hollygala-egg';
	settings.bounties[settings.egg] = null;
	await page.locator('#egg').click();
	await page.getByRole('option', { name: 'Hollygala Egg', exact: true }).click();
	await clearBounty(page);

	const trigger = page.getByRole('button', { name: 'Pet table settings' });
	await trigger.click();
	const group = page.getByRole('group', { name: 'Aggregate Chances' });
	const options = ['Any Legendary', 'Any Secret+', 'Any Celestial+', 'Any Infinity+'];
	for (const name of options) {
		const button = group.getByRole('button', { name, exact: true });
		await expect(button).toHaveAttribute('aria-pressed', 'false');
		await button.click();
		await expect(button).toHaveAttribute('aria-pressed', 'true');
	}
	await page.keyboard.press('Escape');

	const table = page.getByRole('table', { name: 'Pet Chances' });
	const row = (name: string) => table.getByRole('row').filter({ hasText: name });
	const displayedRows = await table.getByRole('row').evaluateAll((elements) =>
		elements.slice(1).map((element) => {
			const cell = element.querySelector('td');
			const badge = cell?.querySelector('[data-slot="badge"]');
			const rarityClass = Array.from(badge?.classList ?? []).find((name) =>
				name.startsWith('pet-rarity-badge--')
			);
			return {
				name: cell?.innerText ?? '',
				rarity: rarityClass?.slice('pet-rarity-badge--'.length)
			};
		})
	);
	const rarityOrder = [
		'common',
		'unique',
		'rare',
		'epic',
		'legendary',
		'secret',
		'celestial',
		'infinity',
		'void'
	];
	const rowRanks = displayedRows.map((entry) => rarityOrder.indexOf(entry.rarity ?? ''));
	expect(rowRanks.every((rank) => rank >= 0)).toBe(true);
	expect(rowRanks).toEqual([...rowRanks].toSorted((a, b) => a - b));
	for (const [name, rarity] of [
		['Any Legendary', 'legendary'],
		['Any Secret+', 'secret'],
		['Any Celestial+', 'celestial'],
		['Any Infinity+', 'infinity']
	]) {
		const aggregateRow = row(name);
		await expect(aggregateRow.getByText(name, { exact: true })).toBeVisible();
		await expect(aggregateRow.locator('span[aria-hidden="true"]')).toHaveText('◯');
		await expect(aggregateRow.locator('span[aria-hidden="true"]')).toBeVisible();
		await expect(aggregateRow.locator('[data-slot="badge"]')).toHaveClass(
			new RegExp(`pet-rarity-badge--${rarity}`)
		);
		await expect(aggregateRow.locator('[data-slot="badge"]')).toBeVisible();
	}
	const selection = toSelection(engine.data, settings, day);
	async function expectSums(xl: boolean, superLegendary: boolean) {
		const pets = engine.calculateEgg(settings.egg, selection, { variants: { xl } }).pets;
		expect(pets.some((pet) => pet.tags.includes('void'))).toBe(true);
		const groups: [string, PetResult[]][] = [
			['Any Secret+', pets.filter((pet) => pet.rarity === 'secret')],
			[
				'Any Celestial+',
				pets.filter(
					(pet) =>
						pet.rarity === 'secret' &&
						pet.tags.some((tag) => ['celestial', 'infinity', 'void'].includes(tag))
				)
			],
			[
				'Any Infinity+',
				pets.filter(
					(pet) =>
						pet.rarity === 'secret' && pet.tags.some((tag) => ['infinity', 'void'].includes(tag))
				)
			]
		];
		for (const [name, members] of groups) {
			const sums = [0, 0, 0, 0];
			for (const pet of members) {
				const suffix = `${xl ? '-xl' : ''}${superLegendary && pet.variantChances.super > 0 ? '-super' : ''}`;
				const values = [
					suffix ? pet.combos[suffix.slice(1)] : pet.chance,
					pet.combos[`shiny${suffix}`],
					pet.combos[`mythic${suffix}`],
					pet.combos[`shiny-mythic${suffix}`]
				];
				values.forEach((value, i) => (sums[i] += value));
			}
			await expect(row(name)).toHaveCount(1);
			for (const [index, sum] of sums.entries()) {
				await expect(
					row(name)
						.getByRole('cell')
						.nth(index + 1)
				).toHaveText(formatChance(sum));
			}
		}
	}
	await expectSums(false, false);
	await page.getByRole('button', { name: 'XL', exact: true }).click();
	await page.getByRole('button', { name: 'Super Legendary', exact: true }).click();
	await expectSums(true, true);

	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(entry) => entry.name === 'bgsi-hatching-helper-settings'
			);
			return cookie && JSON.parse(decodeURIComponent(cookie.value)).settings.petAggregates;
		})
		.toEqual(['legendary', 'secret', 'celestial', 'infinity']);
	await page.reload();
	await expectSums(true, true);
	await trigger.click();
	for (const name of options) {
		await expect(group.getByRole('button', { name, exact: true })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	}
	await page.keyboard.press('Escape');

	await page.locator('#egg').click();
	await page.getByRole('option', { name: 'Rainbow Egg', exact: true }).click();
	await clearBounty(page);
	await expect(row('Any Secret+')).toHaveCount(1);
	await expect(row('Any Celestial+')).toHaveCount(0);
	await expect(row('Any Infinity+')).toHaveCount(0);
	await trigger.click();
	await group.getByRole('button', { name: 'Any Secret+', exact: true }).click();
	await page.keyboard.press('Escape');
	await expect(row('Any Celestial+')).toHaveCount(1);
	await expect(row('Any Infinity+')).toHaveCount(0);
});
