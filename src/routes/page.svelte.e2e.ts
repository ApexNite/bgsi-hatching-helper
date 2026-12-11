import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'vite';
import type { Engine } from '../lib/calc/index.js';
import type * as HatchSettingsModule from '../lib/settings/hatch-settings.js';
import type { HatchSettings } from '../lib/settings/hatch-settings.js';
import type * as ChanceFormatModule from '../lib/chance-format.js';
import type * as PetOrderModule from '../lib/pet-order.js';
import type * as HatchTimeFormatModule from '../lib/hatch-time-format.js';

let engine: Engine;
let defaultSettings: typeof HatchSettingsModule.defaultSettings;
let enchantGroups: typeof HatchSettingsModule.enchantGroups;
let toSelection: typeof HatchSettingsModule.toSelection;
let formatChance: typeof ChanceFormatModule.formatChance;
let comparePets: typeof PetOrderModule.comparePets;
let formatHatchTime: typeof HatchTimeFormatModule.formatHatchTime;
let meanSecondsToHatch: typeof import('../lib/calc/index.js').meanSecondsToHatch;
let secondsForConfidence: typeof import('../lib/calc/index.js').secondsForConfidence;
const day = new Date('2026-11-03T12:00:00Z');

test.beforeAll(async () => {
	test.setTimeout(120_000);
	// Use Vite's JSON/TypeScript loader, just as the app does.
	const vite = await createServer({ configFile: false, server: { middlewareMode: true } });
	try {
		({ meanSecondsToHatch, secondsForConfidence } =
			await vite.ssrLoadModule('/src/lib/calc/index.ts'));
		engine = (await vite.ssrLoadModule('/src/lib/calc/index.ts')).getEngine();
		({ defaultSettings, enchantGroups, toSelection } = await vite.ssrLoadModule(
			'/src/lib/settings/hatch-settings.ts'
		));
		({ formatChance } = await vite.ssrLoadModule('/src/lib/chance-format.ts'));
		({ comparePets } = await vite.ssrLoadModule('/src/lib/pet-order.ts'));
		({ formatHatchTime } = await vite.ssrLoadModule('/src/lib/hatch-time-format.ts'));
	} finally {
		await vite.close();
	}
});

async function select(page: Page, id: string, name: string) {
	await page.locator(`#${id}`).click();
	await page.getByRole('option', { name, exact: true }).click();
}

async function expectPets(
	page: Page,
	settings: HatchSettings,
	manualStats?: Record<string, number>
) {
	const result = engine.calculateEgg(settings.egg, {
		...toSelection(engine.data, settings, day),
		manualStats
	});
	const table = page.getByRole('table', { name: 'Pet Chances' });
	await expect(table).toBeVisible();
	await expect(table.getByRole('columnheader')).toHaveText([
		'Pet',
		'Normal',
		'Shiny',
		'Mythic',
		'Shiny Mythic'
	]);
	await expect
		.poll(() =>
			table.locator('tbody tr').evaluateAll((rows) =>
				rows.map((row) => {
					const cells = row.querySelectorAll('td');
					const img = cells[0].querySelector('img');
					const frame = img?.closest('[data-slot="pet-image"]');
					const nameCell = cells[0].cloneNode(true) as HTMLElement;
					nameCell.querySelector('[data-slot="badge"]')?.remove();
					const label = frame?.nextElementSibling;
					return {
						name: nameCell.textContent?.trim(),
						rarity: cells[0].querySelector('[data-slot="badge"]')?.textContent?.trim(),
						chances: Array.from(cells)
							.slice(1)
							.map((cell) => cell.textContent?.trim()),
						image: img ? new URL(img.src).pathname : null,
						alt: img?.getAttribute('alt'),
						loading: img?.loading,
						width: img?.width,
						height: img?.height,
						imageBeforeLabel: label?.textContent?.includes(nameCell.textContent?.trim() ?? '')
					};
				})
			)
		)
		.toEqual(
			result.pets.toSorted(comparePets).map((pet) => ({
				name: pet.name,
				rarity: (
					['void', 'infinity', 'celestial'].find((tag) => pet.tags.includes(tag)) ?? pet.rarity
				).replace(/^./, (letter) => letter.toUpperCase()),
				chances: [
					formatChance(pet.chance),
					formatChance(pet.combos.shiny),
					formatChance(pet.combos.mythic),
					formatChance(pet.combos['shiny-mythic'])
				],
				image: `/images/pets/${pet.id}/normal.webp`,
				alt: '',
				loading: 'lazy',
				width: 40,
				height: 40,
				imageBeforeLabel: true
			}))
		);
}

async function expectVariants(page: Page, petIds: string[], unlocked: boolean[]) {
	const table = page.getByRole('table', { name: 'Pet Chances' });
	for (const id of petIds) {
		const name = engine.data.pets.find((pet) => pet.id === id)!.name;
		const row = table.locator('tbody tr').filter({
			has: page.getByText(name, { exact: true })
		});
		for (const [index, enabled] of unlocked.entries()) {
			const cell = row.getByRole('cell').nth(index + 2);
			if (!enabled) {
				await expect(cell).toHaveText('-');
				continue;
			}
			// Assert actual positive odds, independently of the shared formatter/engine expectation.
			await expect
				.poll(async () => {
					const text = (await cell.innerText()).replaceAll(',', '');
					return text.startsWith('1 / ')
						? 1 / Number(text.slice(4))
						: text.endsWith('%')
							? Number(text.slice(0, -1)) / 100
							: NaN;
				})
				.toBeGreaterThan(0);
		}
	}
}

test('XL and Super Legendary toggles update eligible pets and combined chances', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	settings.egg = 'void-egg';
	await select(page, 'egg', 'Void Egg');

	const table = page.getByRole('table', { name: 'Pet Chances' });
	const xlToggle = page.getByRole('button', { name: 'XL', exact: true });
	const superToggle = page.getByRole('button', { name: 'Super Legendary', exact: true });
	const selection = toSelection(engine.data, settings, day);

	async function expectDisplay(xl: boolean, superLegendary: boolean) {
		const result = engine.calculateEgg(settings.egg, selection, { variants: { xl } });
		for (const id of ['void-kitty', 'nullvoid']) {
			const pet = result.pets.find((entry) => entry.id === id)!;
			const isSuper = superLegendary && pet.variantChances.super > 0;
			const suffix = `${xl ? '-xl' : ''}${isSuper ? '-super' : ''}`;
			const chances = [
				suffix ? pet.combos[suffix.slice(1)] : pet.chance,
				pet.combos[`shiny${suffix}`],
				pet.combos[`mythic${suffix}`],
				pet.combos[`shiny-mythic${suffix}`]
			];
			const row = table.locator('tbody tr').filter({
				has: page.getByText(pet.name, { exact: true })
			});
			const badge = row.locator('[data-slot="badge"]');
			const rarity = (
				['void', 'infinity', 'celestial'].find((tag) => pet.tags.includes(tag)) ?? pet.rarity
			).replace(/^./, (letter) => letter.toUpperCase());
			await expect(badge).toContainText(rarity);
			if (isSuper) await expect(badge).toContainText('Super');
			else await expect(badge).not.toContainText('Super');
			const xlLabel = badge.getByText('XL', { exact: true });
			await expect(xlLabel).toHaveCount(xl ? 1 : 0);
			if (xl) {
				expect(
					await xlLabel.evaluate((element) => Number(getComputedStyle(element).fontWeight))
				).toBeGreaterThanOrEqual(700);
			}
			await expect(row.getByRole('cell').locator('[data-slot="pet-super-badge"]')).toHaveCount(
				isSuper ? 1 : 0
			);
			await expect
				.poll(() =>
					row
						.locator('[data-slot="pet-artwork"]')
						.evaluate((art) => art.getBoundingClientRect().width)
				)
				.toBe(xl ? 80 : 40);
			for (const [index, chance] of chances.entries()) {
				await expect(row.getByRole('cell').nth(index + 1)).toHaveText(formatChance(chance));
			}
		}
	}

	await expectDisplay(false, false);
	await xlToggle.click();
	await expectDisplay(true, false);
	await superToggle.click();
	await expectDisplay(true, true);

	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await page.getByRole('radio', { name: 'Mean', exact: true }).click();
	await page.keyboard.press('Escape');
	const nullvoid = engine
		.calculateEgg(settings.egg, selection, { variants: { xl: true } })
		.pets.find((pet) => pet.id === 'nullvoid')!;
	const estimate = meanSecondsToHatch(
		nullvoid.combos['xl-super'],
		engine.eggsPerSecond(selection, settings.egg)
	);
	const row = table.locator('tbody tr').filter({
		has: page.getByText(nullvoid.name, { exact: true })
	});
	await expect(row.getByRole('cell').nth(1).locator('span')).toHaveText(
		formatHatchTime(estimate, 'en')
	);
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await page.getByRole('radio', { name: 'Mean', exact: true }).click();
	await page.keyboard.press('Escape');

	await xlToggle.click();
	await expectDisplay(false, true);
	await superToggle.click();
	await expectDisplay(false, false);
});

test('hiding legendaries keeps only the super variant and its chances', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	settings.egg = 'void-egg';
	await select(page, 'egg', 'Void Egg');

	const pet = engine
		.calculateEgg(settings.egg, toSelection(engine.data, settings, day))
		.pets.find((entry) => entry.id === 'nullvoid')!;
	const table = page.getByRole('table', { name: 'Pet Chances' });
	const row = table.locator('tbody tr').filter({ has: page.getByText(pet.name, { exact: true }) });
	await expect(row.getByRole('cell').nth(1)).toHaveText(formatChance(pet.chance));
	await expect(row.locator('[data-slot="pet-super-badge"]')).toHaveCount(0);

	await page.getByRole('button', { name: 'Super Legendary', exact: true }).click();
	await page.getByRole('button', { name: 'Pet table filters' }).click();
	await page.getByRole('button', { name: 'Hide legendary pets' }).click();
	await page.keyboard.press('Escape');

	await expect(row).toHaveCount(1);
	await expect(row.locator('[data-slot="badge"]')).toContainText('Super');
	await expect(row.locator('[data-slot="pet-super-badge"]')).toHaveCount(1);
	await expect(table.getByText('Dark Phoenix', { exact: true })).toHaveCount(0);
	for (const [index, key] of [
		'super',
		'shiny-super',
		'mythic-super',
		'shiny-mythic-super'
	].entries()) {
		await expect(row.getByRole('cell').nth(index + 1)).toHaveText(formatChance(pet.combos[key]));
	}
	expect(formatChance(pet.combos.super)).not.toBe(formatChance(pet.chance));

	await page.getByRole('button', { name: 'Super Legendary', exact: true }).click();
	await expect(row).toHaveCount(0);
});

test('XL and Super Legendary choices survive reload independently', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', 'Void Egg');

	const cookieValue = async () =>
		(await page.context().cookies()).find(
			(cookie) => cookie.name === 'bgsi-hatching-helper-settings'
		)?.value;
	await expect
		.poll(async () => {
			const value = await cookieValue();
			return value && JSON.parse(decodeURIComponent(value)).settings.egg;
		})
		.toBe('void-egg');

	const xl = page.getByRole('button', { name: 'XL', exact: true });
	const superLegendary = page.getByRole('button', { name: 'Super Legendary', exact: true });
	const petName = engine.data.pets.find((pet) => pet.id === 'nullvoid')!.name;
	const row = page.getByRole('row').filter({ has: page.getByText(petName, { exact: true }) });

	for (const [toggle, xlEnabled, superEnabled] of [
		[xl, true, false],
		[superLegendary, true, true],
		[xl, false, true],
		[superLegendary, false, false]
	] as const) {
		const previousCookie = await cookieValue();
		await toggle.click();
		await expect.poll(cookieValue).not.toBe(previousCookie);
		await page.reload();
		await expect(xl).toHaveAttribute('aria-pressed', String(xlEnabled));
		await expect(superLegendary).toHaveAttribute('aria-pressed', String(superEnabled));
		await expect(row.locator('[data-slot="badge"]').getByText('XL', { exact: true })).toHaveCount(
			xlEnabled ? 1 : 0
		);
		await expect(row.locator('[data-slot="pet-super-badge"]')).toHaveCount(superEnabled ? 1 : 0);
	}
});

test('one hatch time mode applies to every chance and survives reload', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	const table = page.getByRole('table', { name: 'Pet Chances' });
	const row = table.locator('tbody tr').first();
	await expect(row.getByRole('cell').nth(1).locator('span')).toHaveCount(0);

	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await expect(page.getByRole('heading', { name: 'Hatching Time', exact: true })).toBeVisible();
	const group = page.getByRole('group', { name: 'Hatching Time' });
	await expect(group).toHaveAttribute('data-orientation', 'horizontal');

	async function expectEstimates(name: string) {
		const selection = toSelection(engine.data, settings, day);
		const pet = engine.calculateEgg(settings.egg, selection).pets.toSorted(comparePets)[0];
		const rate = engine.eggsPerSecond(selection, settings.egg);
		const chances = [pet.chance, pet.combos.shiny, pet.combos.mythic, pet.combos['shiny-mythic']];
		for (const [index, chance] of chances.entries()) {
			const time = (seconds: number) => formatHatchTime(seconds, 'en');
			const estimates: Record<string, string> = {
				Mean: time(meanSecondsToHatch(chance, rate)),
				Median: time(secondsForConfidence(chance, rate, 0.5)),
				Range: `${time(secondsForConfidence(chance, rate, 0.5))} - ${time(secondsForConfidence(chance, rate, 0.9))}`,
				'99%': time(secondsForConfidence(chance, rate, 0.99))
			};
			await expect(
				row
					.getByRole('cell')
					.nth(index + 1)
					.locator('span')
			).toHaveText(chance > 0 && rate > 0 ? [estimates[name]] : []);
		}
	}

	for (const name of ['Mean', 'Median', 'Range', '99%']) {
		await group.getByRole('radio', { name, exact: true }).click();
		await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
		await expectEstimates(name);
	}
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	settings.eggsPerHatch = 2;
	await page.locator('#eggs-per-hatch').fill('2');
	await expectEstimates('99%');
	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(item) => item.name === 'bgsi-hatching-helper-settings'
			);
			return cookie && JSON.parse(decodeURIComponent(cookie.value)).settings.petTable;
		})
		.toBe('confidence99');
	await page.reload();
	await expectEstimates('99%');
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await expect(group.getByRole('radio', { name: '99%', exact: true })).toBeChecked();
	await group.getByRole('radio', { name: '99%', exact: true }).click();
	await expect(group.getByRole('radio', { checked: true })).toHaveCount(0);
	await expect(row.getByRole('cell').nth(1).locator('span')).toHaveCount(0);
	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(item) => item.name === 'bgsi-hatching-helper-settings'
			);
			return cookie && JSON.parse(decodeURIComponent(cookie.value)).settings.petTable;
		})
		.toBe('');
	await page.reload();
	await expect(row.getByRole('cell').nth(1).locator('span')).toHaveCount(0);
});

test('long hatch-time estimates wrap without increasing pet-table scroll width', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const table = page.getByRole('table', { name: 'Pet Chances' });
	const scrollWidthWithoutEstimates = await table.evaluate(
		(element) => element.parentElement!.scrollWidth
	);
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await page
		.getByRole('group', { name: 'Hatching Time' })
		.getByRole('radio', { name: 'Mean' })
		.click();

	const estimate = table.locator('tbody tr').first().getByRole('cell').nth(1).locator('div span');
	await expect(estimate).toBeVisible();
	const tableMetrics = await table.evaluate((element) => {
		const container = element.parentElement!;
		return { scrollWidth: container.scrollWidth, clientWidth: container.clientWidth };
	});
	expect(tableMetrics.scrollWidth).toBeLessThanOrEqual(scrollWidthWithoutEstimates);
	expect(tableMetrics.scrollWidth).toBeLessThanOrEqual(tableMetrics.clientWidth);

	const normalEstimateMetrics = await estimate.evaluate((element) => {
		const range = document.createRange();
		range.selectNodeContents(element);
		const lineCount = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)))
			.size;
		return { lineCount, containerWidth: element.parentElement!.getBoundingClientRect().width };
	});
	expect(normalEstimateMetrics.lineCount).toBe(1);
	expect(normalEstimateMetrics.containerWidth).toBeLessThanOrEqual(128);

	for (const text of [
		'An exceptionally long hatch-time estimate with many words and a very distant date',
		'unbrokenhatchtimevalue'.repeat(80)
	]) {
		const metrics = await estimate.evaluate((element, value) => {
			element.textContent = value;
			const container = element.parentElement!;
			const tableElement = element.closest('table')!;
			const scrollContainer = tableElement.parentElement!;
			const range = document.createRange();
			range.selectNodeContents(element);
			const lineCount = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)))
				.size;
			return {
				lineCount,
				scrollWidth: scrollContainer.scrollWidth,
				clientWidth: scrollContainer.clientWidth,
				containerWidth: container.getBoundingClientRect().width
			};
		}, text);

		expect(metrics.lineCount).toBeGreaterThan(1);
		expect(metrics.containerWidth).toBeLessThanOrEqual(128);
		expect(metrics.scrollWidth).toBe(tableMetrics.scrollWidth);
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
	}
});

test('zero-chance cells have no hatch time content', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', 'Rainbow Egg');
	await page.getByRole('tab', { name: 'Progress', exact: true }).click();
	await select(page, 'pets-mastery', 'Level 6');
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	const row = page
		.getByRole('table', { name: 'Pet Chances' })
		.locator('tbody tr')
		.filter({
			has: page.getByText('Red Golem', { exact: true })
		});
	for (const name of ['Mean', 'Median', 'Range', '99%']) {
		await page.getByRole('radio', { name, exact: true }).click();
		await expect(row.getByRole('cell').nth(1).locator('span')).toHaveCount(1);
		for (const index of [2, 3, 4]) {
			await expect(row.getByRole('cell').nth(index)).toHaveText('-');
			await expect(row.getByRole('cell').nth(index).locator('div')).toHaveCount(0);
		}
	}
});

test('desktop settings card stays content-sized beside the default Infinity pet table', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await expectPets(page, defaultSettings());

	const settings = await page
		.getByText('Hatching Settings', { exact: true })
		.locator('xpath=ancestor::*[@data-slot="card"][1]')
		.boundingBox();
	const table = await page
		.getByText('Pet Chances', { exact: true })
		.locator('xpath=ancestor::*[@data-slot="card"][1]')
		.boundingBox();
	expect(settings).not.toBeNull();
	expect(table).not.toBeNull();
	expect(table!.height).toBeGreaterThan(settings!.height);
	expect(settings!.y + settings!.height).toBeLessThan(table!.y + table!.height);
});

test('pet table follows the default egg, infinity world, egg and luck source', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	await expectPets(page, settings);
	await expectVariants(page, ['hexarium', 'vantaknight'], [true, true, true]);

	settings.infinityWorld = 'seven-seas';
	await select(page, 'world', engine.data.worlds.find((w) => w.id === 'seven-seas')!.name);
	await expectPets(page, settings);

	settings.egg = 'nightmare-egg';
	await select(page, 'egg', engine.data.eggs.find((e) => e.id === settings.egg)!.name);
	await expectPets(page, settings);
	await expect(page.locator('#world')).toHaveCount(0);

	settings.sources.rift = { level: '5x' };
	await select(page, 'rift', '5x');
	await expectPets(page, settings);
	await expect(page.getByRole('table').locator('caption')).toContainText('including all variants');
});

test('enchant rows without dedicated icons have no image', async ({ page }) => {
	await page.goto('/');
	await select(page, 'egg', 'Common Egg');
	await page.getByRole('tab', { name: 'Enchants', exact: true }).click();

	await expect(
		page
			.locator('.setting-row')
			.filter({ has: page.locator('#high-roller') })
			.locator('img')
	).toHaveCount(0);
});

test('all enchant controls are visible and legacy counts survive edits and reload', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	const settings = defaultSettings();
	settings.egg = 'common-egg';
	settings.sources['super-luck'] = { count: 2 };
	settings.sources['super-luck-plus'] = { count: 1 };
	settings.sources['high-roller'] = { count: 3 };
	await page.context().addCookies([
		{
			name: 'bgsi-hatching-helper-settings',
			value: encodeURIComponent(
				JSON.stringify({
					version: 1,
					settings: { ...settings, enchants: ['super-luck'] },
					mode: 'calculated'
				})
			),
			url: 'http://localhost:4173'
		}
	]);
	await page.goto('/');
	await expectPets(page, settings);
	await page.getByRole('tab', { name: 'Enchants', exact: true }).click();
	await expect(page.locator('#enchants')).toHaveCount(0);
	const egg = engine.data.eggs.find((e) => e.id === settings.egg)!;
	for (const group of enchantGroups(engine.data, egg, 'enchants')) {
		await expect(
			page.locator(`[id="${group.plus ? `${group.id}-base` : group.id}"]`)
		).toBeVisible();
		if (group.plus) await expect(page.locator(`[id="${group.plus.id}"]`)).toBeVisible();
	}
	await expect(page.locator('#super-luck-base')).toHaveValue('2');
	await expect(page.locator('#super-luck-plus')).toHaveValue('1');
	await expect(page.locator('#high-roller')).toHaveValue('3');
	await page.locator('#high-roller').fill('4');
	settings.sources['high-roller'] = { count: 4 };
	await expectPets(page, settings);
	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find((c) => c.name.includes('settings'));
			return cookie ? JSON.parse(decodeURIComponent(cookie.value)).settings : null;
		})
		.toMatchObject({ egg: settings.egg, sources: settings.sources });
	await page.reload();
	await expectPets(page, settings);
	await page.getByRole('tab', { name: 'Enchants', exact: true }).click();
	await expect(page.locator('#super-luck-base')).toHaveValue('2');
	await expect(page.locator('#super-luck-plus')).toHaveValue('1');
	await expect(page.locator('#high-roller')).toHaveValue('4');
});

test('egg combobox searches and fits its trigger on desktop and mobile', async ({ page }) => {
	for (const width of [1440, 375]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		const trigger = page.locator('#egg');
		await trigger.click();
		const popup = page.locator('[data-slot="popover-content"]');
		await expect(popup).toBeVisible();
		await expect
			.poll(async () => {
				const triggerBox = await trigger.boundingBox();
				const popupBox = await popup.boundingBox();
				return Math.abs((triggerBox?.width ?? 0) - (popupBox?.width ?? 0));
			})
			.toBeLessThan(1);

		const search = popup.locator('[data-slot="command-input"]');
		await search.fill('nightmare');
		await expect(page.getByRole('option', { name: 'Nightmare Egg', exact: true })).toBeVisible();
		await expect(page.getByRole('option', { name: 'Wintery Egg', exact: true })).toHaveCount(0);
		await page.getByRole('option', { name: 'Nightmare Egg', exact: true }).click();
		await expect(trigger).toContainText('Nightmare Egg');
		await expect(trigger).toBeFocused();
		await page.reload();
		await expect(trigger).toContainText('Nightmare Egg');
	}
});

test('Halloween eggs and alternate states are absent while Wintery and Admin DIY remain selectable', async ({
	page
}) => {
	await page.goto('/');
	await page.locator('#egg').click();
	for (const name of [
		'Skelly Egg',
		'Vampire Egg',
		'Creaking Egg',
		'Luminant Egg',
		'Super Halloween Egg'
	]) {
		await expect(page.getByRole('option', { name: new RegExp(name) })).toHaveCount(0);
	}
	for (const name of ['Wintery Egg', 'Admin DIY Egg']) {
		const option = page.getByRole('option', { name, exact: true });
		await expect(option).toBeVisible();
		await expect(option).toBeEnabled();
	}
	await page.keyboard.press('Escape');
	for (const name of ['Wintery Egg', 'Admin DIY Egg']) {
		await select(page, 'egg', name);
		await expect(page.locator('#egg')).toContainText(name);
	}
});

test('Wintery Egg rows follow rarity, secret tier and descending chance with stable ties', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', 'Wintery Egg');
	// Literal semantic expectation, including Tuesday's injected Celestial secret.
	// Independent of comparePets and calculateEgg.
	await expect
		.poll(() =>
			page
				.getByRole('table')
				.locator('tbody tr td:first-child')
				.evaluateAll((cells) =>
					cells.map((cell) => {
						const nameCell = cell.cloneNode(true) as HTMLElement;
						nameCell.querySelector('[data-slot="badge"]')?.remove();
						return nameCell.textContent?.trim();
					})
				)
		)
		.toEqual([
			'Snow Mole',
			'Frozen Cube',
			'Cold Judgement',
			'Frost Jelly',
			'Dual Cones',
			'Icetide Passerine',
			'OG Blizzard Bell',
			'Blizzard Kitsune',
			'Black Sparkletime',
			'OG Wintery Champion',
			'Ice Queen Seal',
			'Frostglint Shard',
			'Eternal Snow Soul',
			'The King Polar Bear',
			'OG Snowy Leviathan'
		]);
});

test('Pets Mastery None, level 2 and level 6 retain variant gates and saved choices on reload', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	settings.egg = 'rainbow-egg';
	await select(page, 'egg', engine.data.eggs.find((egg) => egg.id === settings.egg)!.name);
	await page.getByRole('tab', { name: 'Progress', exact: true }).click();
	await expect(page.locator('#pets-mastery')).toContainText('Level 6');

	for (const level of [undefined, 'level-2', 'level-6']) {
		const label = level ? `Level ${level.slice(6)}` : 'None';
		await select(page, 'pets-mastery', level ? label : 'Level 6');
		if (level) settings.sources['pets-mastery'] = { level };
		else delete settings.sources['pets-mastery'];
		const unlocked = [!!level, level === 'level-6', level === 'level-6'];
		await expectPets(page, settings);
		await expectVariants(page, ['hexarium', 'vantaknight'], unlocked);
		await expectVariants(page, ['red-golem'], [!!level, false, false]);
		await expect
			.poll(async () => {
				const cookie = (await page.context().cookies()).find((c) => c.name.includes('settings'));
				return cookie ? JSON.parse(decodeURIComponent(cookie.value)).settings.sources : null;
			})
			.toEqual(settings.sources);
		await page.reload();
		await expectPets(page, settings);
		await expectVariants(page, ['hexarium', 'vantaknight'], unlocked);
		await page.getByRole('tab', { name: 'Progress', exact: true }).click();
		await expect(page.locator('#pets-mastery')).toContainText(label);
	}
});

test('mastery select displays generic levels including the maximum', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await page.getByRole('tab', { name: 'Progress', exact: true }).click();
	await select(page, 'pets-mastery', 'Level 23 (Max)');
	await expect(page.locator('#pets-mastery')).toContainText('Level 23 (Max)');
});

test('settings select clears an active option by mouse or keyboard', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await page.getByRole('tab', { name: 'Progress', exact: true }).click();
	const mastery = page.locator('#pets-mastery');
	await expect(mastery).toContainText('Level 6');
	await mastery.click();
	await expect(page.getByRole('option', { name: 'None', exact: true })).toHaveCount(0);
	await page.getByRole('option', { name: 'Level 6', exact: true }).click();
	await expect(mastery).toContainText('None');
	await select(page, 'pets-mastery', 'Level 2');
	await mastery.focus();
	await page.keyboard.press('Enter');
	await page.keyboard.press('Enter');
	await expect(mastery).toContainText('None');
	await page.reload();
	await page.getByRole('tab', { name: 'Progress', exact: true }).click();
	await expect(mastery).toContainText('None');
});

test('rift uses a selectable 1x option while bounty clears to a placeholder', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', 'Nightmare Egg');
	const rift = page.locator('#rift');
	await expect(rift).toContainText('1x');
	await expect(rift).not.toHaveAttribute('data-placeholder', '');
	await rift.click();
	const riftOptions = page.getByRole('option');
	await expect(riftOptions.first()).toHaveText('1x');
	await expect(riftOptions.first()).toHaveAttribute('aria-selected', 'true');
	await riftOptions.getByText('5x', { exact: true }).click();
	await select(page, 'rift', '5x');
	await expect(rift).toContainText('5x');
	await select(page, 'rift', '1x');
	await expect(rift).toContainText('1x');
	await select(page, 'rift', 'Other');
	await expect(page.locator('#rift-other')).toBeVisible();
	await select(page, 'rift', 'Other');
	await expect(page.locator('#rift-other')).toBeVisible();
	await select(page, 'rift', '1x');
	await expect(page.locator('#rift-other')).toHaveCount(0);
	await expect(rift).toContainText('1x');
	await select(page, 'bounty', 'Arctic Tundra');
	await select(page, 'bounty', 'Arctic Tundra');
	await expect(page.locator('#bounty')).toContainText('None');
	await page.reload();
	await expect(rift).toContainText('1x');
	await expect(rift).not.toHaveAttribute('data-placeholder', '');
	await expect(page.locator('#bounty')).toContainText('None');
});

test('manual menu values drive chances, retain hidden source stages, and survive mode changes and reload', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	const settings = defaultSettings();
	settings.egg = 'nightmare-egg';
	settings.sources.rift = { level: '5x' };
	await select(page, 'egg', engine.data.eggs.find((e) => e.id === settings.egg)!.name);
	await select(page, 'rift', '5x');
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	const xlBases = engine.data.variants.find((variant) => variant.id === 'xl')!.baseByRarity!;
	const baseSecretXlChance = xlBases.secret!;
	await expect(page.locator('#xlChance')).toHaveValue(String(Math.round(1 / baseSecretXlChance)));
	await page.locator('#luck').fill('250');
	const manualStats = {
		luck: 3.5,
		secretLuck: 1,
		infinityLuck: 1,
		celestialLuck: 1,
		shinyChance: 1 / 40,
		mythicChance: 1 / 100,
		xlChance: 1,
		hatchSpeed: 1
	};
	await expectPets(page, settings, manualStats);

	async function expectXlChances(secretChance: number) {
		await page.getByRole('button', { name: 'XL', exact: true }).click();
		const result = engine.calculateEgg(settings.egg, {
			...toSelection(engine.data, settings, day),
			manualStats
		});
		const table = page.getByRole('table', { name: 'Pet Chances' });
		for (const pet of result.pets) {
			const xlChance = Math.min(1, (secretChance * xlBases[pet.rarity]!) / baseSecretXlChance);
			const row = table.locator('tbody tr').filter({
				has: page.getByText(pet.name, { exact: true })
			});
			await expect(row.getByRole('cell').nth(1)).toHaveText(formatChance(pet.chance * xlChance));
		}
		await page.getByRole('button', { name: 'XL', exact: true }).click();
	}
	await expectXlChances(baseSecretXlChance);

	const entries = {
		secretLuck: '3',
		infinityLuck: '2',
		celestialLuck: '4',
		shinyChance: '20',
		mythicChance: '50',
		xlChance: '10',
		hatchSpeed: '150'
	};
	for (const [id, value] of Object.entries(entries)) {
		await page.locator(`#${id}`).fill(value);
	}
	Object.assign(manualStats, {
		secretLuck: 3,
		infinityLuck: 2,
		celestialLuck: 4,
		shinyChance: 1 / 20,
		mythicChance: 1 / 50,
		xlChance: 1 / 10 / baseSecretXlChance,
		hatchSpeed: 1.5
	});
	await expectPets(page, settings, manualStats);
	await expectXlChances(1 / 10);
	await page.getByRole('tab', { name: 'Calculated', exact: true }).click();
	await expectPets(page, settings);
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	await expect(page.locator('#luck')).toHaveValue('250');
	await expectPets(page, settings, manualStats);

	await expect
		.poll(
			async () => (await page.context().cookies()).find((c) => c.name.includes('settings'))?.value
		)
		.toContain('manual');
	await page.reload();
	await expect(page.getByRole('tab', { name: 'Manual', exact: true })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await expect(page.locator('#luck')).toHaveValue('250');
	await expect(page.locator('#xlChance')).toHaveValue('10');
	await expectPets(page, settings, manualStats);
});

test('blank manual stats behave as zero and remain blank after reload', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	const settings = defaultSettings();
	settings.egg = 'common-egg';
	await select(page, 'egg', 'Common Egg');
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	const range = page.getByRole('radio', { name: 'Range', exact: true });
	if (await range.isChecked()) await range.click();
	await page.keyboard.press('Escape');
	const values = {
		luck: { input: '250', stat: 3.5, blank: 1 },
		secretLuck: { input: '3', stat: 3, blank: 0 },
		infinityLuck: { input: '2', stat: 2, blank: 0 },
		celestialLuck: { input: '4', stat: 4, blank: 0 },
		shinyChance: { input: '20', stat: 1 / 20, blank: 0 },
		mythicChance: { input: '50', stat: 1 / 50, blank: 0 },
		xlChance: {
			input: '10',
			stat:
				1 / 10 / engine.data.variants.find((variant) => variant.id === 'xl')!.baseByRarity!.secret!,
			blank: 0
		},
		hatchSpeed: { input: '150', stat: 1.5, blank: 0 }
	};
	const manualStats = Object.fromEntries(
		Object.entries(values).map(([id, value]) => [id, value.stat])
	);
	for (const [id, value] of Object.entries(values)) {
		await page.locator(`#${id}`).fill(value.input);
	}
	await expectPets(page, settings, manualStats);
	for (const [id, value] of Object.entries(values)) {
		const input = page.locator(`#${id}`);
		await input.fill('');
		manualStats[id] = value.blank;
		await expect(input).toHaveAttribute('aria-invalid', 'false');
		await expectPets(page, settings, manualStats);
		if (id === 'xlChance') {
			await expect(page.getByRole('listitem', { name: /^XL Chance: -/ })).toBeVisible();
		}
		if (id === 'hatchSpeed') {
			await expect(page.getByRole('listitem', { name: /^Hatch Speed: 0%/ })).toBeVisible();
			await expect(page.getByRole('listitem', { name: /^Eggs\/second: 0/ })).toBeVisible();
		}
		await input.fill(value.input);
		manualStats[id] = value.stat;
	}
	for (const [id, value] of Object.entries(values)) {
		await page.locator(`#${id}`).fill('');
		manualStats[id] = value.blank;
	}
	await expectPets(page, settings, manualStats);
	await page.getByRole('tab', { name: 'Calculated', exact: true }).click();
	await expectPets(page, settings);
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	await expectPets(page, settings, manualStats);
	await expect
		.poll(async () => {
			const cookie = (await page.context().cookies()).find(
				(item) => item.name === 'bgsi-hatching-helper-settings'
			);
			return cookie && JSON.parse(decodeURIComponent(cookie.value)).manualValues;
		})
		.toEqual(Object.fromEntries(Object.keys(values).map((id) => [id, null])));
	await page.reload();
	for (const id of Object.keys(values)) {
		await expect(page.locator(`#${id}`)).toHaveValue('');
	}
	await expectPets(page, settings, manualStats);
	for (const [id, invalid] of [
		['luck', '1e309'],
		['shinyChance', '0']
	]) {
		const input = page.locator(`#${id}`);
		await input.fill(invalid);
		await expect(input).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByRole('table', { name: 'Pet Chances' })).toHaveCount(0);
		await input.press('Control+A');
		await input.press('Backspace');
		await expect(input).toHaveAttribute('aria-invalid', 'false');
		await expectPets(page, settings, manualStats);
	}
});

test('invalid manual inputs hide results and expose accessible feedback instead of stale odds', async ({
	page
}) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	const fields = {
		luck: '0',
		secretLuck: '1',
		infinityLuck: '1',
		celestialLuck: '1',
		shinyChance: '40',
		mythicChance: '100',
		xlChance: '1',
		hatchSpeed: '100'
	};
	for (const [id, valid] of Object.entries(fields)) {
		const input = page.locator(`#${id}`);
		const oneIn = ['shinyChance', 'mythicChance', 'xlChance'].includes(id);
		for (const invalid of ['-1', '1e309', ...(oneIn ? ['0', '1.5'] : [])]) {
			await input.fill(invalid);
			await expect(input).toHaveAttribute('aria-invalid', 'true');
			await expect(input).toHaveAttribute('aria-describedby', 'manual-input-error');
			await expect(page.getByRole('alert')).toContainText('Results are hidden');
			await expect(page.getByRole('table')).toHaveCount(0);
			await input.fill(valid);
			await expect(input).toHaveAttribute('aria-invalid', 'false');
			await expect(page.getByRole('alert')).toHaveCount(0);
			await expect(page.getByRole('table')).toBeVisible();
		}
	}
	await page.locator('#luck').fill('-1');
	await page.getByRole('tab', { name: 'Calculated', exact: true }).click();
	await expectPets(page, defaultSettings());
	await page.getByRole('tab', { name: 'Manual', exact: true }).click();
	await expect(page.getByRole('table')).toHaveCount(0);
	await expect(page.getByRole('alert')).toBeVisible();
});

test('pet table uses one normal image per pet with all chance columns', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', engine.data.eggs.find((egg) => egg.id === 'common-egg')!.name);
	const settings = defaultSettings();
	settings.egg = 'common-egg';
	await expectPets(page, settings);
	const images = page.getByRole('table').locator('img[src$="/king-doggy/normal.webp"]');
	await expect(images).toHaveCount(1);
	for (const image of await images.all()) {
		await image.scrollIntoViewIfNeeded();
	}
	const dimensions = await images.evaluateAll(async (images) =>
		Promise.all(
			images.map(async (image) => {
				const img = image as HTMLImageElement;
				await img.decode();
				return { width: img.naturalWidth, height: img.naturalHeight };
			})
		)
	);
	expect(dimensions).toEqual([{ width: 128, height: 128 }]);
});

test('rarity badges sit beneath names and share their animated colors', async ({ page }) => {
	await page.clock.setFixedTime(day);
	await page.goto('/');
	await select(page, 'egg', 'Common Egg');
	const name = page.getByText('Doggy', { exact: true });
	const badge = name.locator('..').locator('[data-slot="badge"]');
	await expect(badge).toHaveText('Common');
	for (const dark of [false, true]) {
		await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), dark);
		await expect(badge).toHaveCSS('filter', 'none');
		await expect(badge).toHaveCSS('color', 'rgb(255, 255, 255)');
		await expect(badge).toHaveCSS('border-top-color', 'rgb(255, 255, 255)');
	}
	await expect(badge).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
	expect((await badge.boundingBox())!.y).toBeGreaterThan((await name.boundingBox())!.y);

	await select(page, 'egg', 'Hollygala Egg');
	const badges = page.getByRole('table').locator('[data-slot="badge"]');
	for (const rarity of ['Infinity', 'Celestial', 'Void']) {
		const special = badges.filter({ hasText: rarity }).first();
		await expect(special).toBeVisible();
		await expect(special).toHaveCSS('background-clip', 'text');
		await expect(special).toHaveCSS('border-top-color', 'rgb(102, 102, 255)');
	}
	const legendary = badges.filter({ hasText: 'Legendary' });
	await expect(legendary).toHaveCount(2);
	const initialColor = await legendary.first().evaluate((item) => getComputedStyle(item).color);
	await expect
		.poll(() => legendary.first().evaluate((item) => getComputedStyle(item).color))
		.not.toBe(initialColor);
	await expect
		.poll(() =>
			legendary.evaluateAll(
				(items) => new Set(items.map((item) => getComputedStyle(item).color)).size
			)
		)
		.toBe(1);
	const gradients = badges.filter({ hasText: /^(Infinity|Celestial|Void)$/ });
	const initial = await gradients
		.first()
		.evaluate((item) => getComputedStyle(item).backgroundPosition);
	await expect
		.poll(() => gradients.first().evaluate((item) => getComputedStyle(item).backgroundPosition))
		.not.toBe(initial);
	expect(
		new Set(
			await gradients.evaluateAll((items) =>
				items.map((item) => getComputedStyle(item).backgroundPosition)
			)
		).size
	).toBe(1);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const stopped = await gradients
		.first()
		.evaluate((item) => getComputedStyle(item).backgroundPosition);
	const stoppedColor = await legendary.first().evaluate((item) => getComputedStyle(item).color);
	await page.waitForTimeout(250);
	await expect(gradients.first()).toHaveCSS('background-position', stopped);
	await expect(legendary.first()).toHaveCSS('color', stoppedColor);
});

test('serves optimized static pet images for every supported variant', async ({ page }) => {
	await page.goto('/');
	const dimensions = await page.evaluate(async () => {
		return Promise.all(
			['normal', 'shiny', 'mythic', 'shiny-mythic'].map(async (variant) => {
				const img = new Image();
				img.src = `/images/pets/king-doggy/${variant}.webp`;
				await img.decode();
				return { width: img.naturalWidth, height: img.naturalHeight };
			})
		);
	});
	expect(dimensions).toEqual(Array(4).fill({ width: 128, height: 128 }));
});
