import { expect, test } from '@playwright/test';

for (const width of [320, 360, 390, 640, 768, 844, 1024, 1340, 1440, 1920, 2560]) {
	for (const path of ['/', '/team-calculator', '/macro']) {
		test(`${path} fits a ${width}px viewport`, async ({ page }) => {
			await page.setViewportSize({ width, height: width === 844 ? 390 : 800 });
			await page.goto(path);
			if (path === '/') await expect(page.locator('#egg')).toBeVisible();
			if (path === '/team-calculator') await expect(page.locator('#account-0')).toBeVisible();

			await expect
				.poll(() =>
					page.evaluate(
						() => document.documentElement.scrollWidth - document.documentElement.clientWidth
					)
				)
				.toBeLessThanOrEqual(1);

			if (path === '/macro') {
				expect(
					await page.evaluate(
						() => document.documentElement.scrollHeight - document.documentElement.clientHeight
					)
				).toBeLessThanOrEqual(1);
			}
			if (path === '/') {
				expect(
					await page
						.getByRole('table', { name: 'Pet Chances' })
						.evaluate(
							(table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth
						)
				).toBeLessThanOrEqual(1);
			}
		});
	}
}

for (const width of [768, 1024, 1340, 1440]) {
	test(`desktop pet chances use aligned table columns at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.locator('#egg').click();
		await page.getByPlaceholder('Search eggs...').fill('Spikey');
		await page.getByRole('option', { name: 'Spikey Egg', exact: true }).click();
		const table = page.getByRole('table', { name: 'Pet Chances' });
		await expect(table).toHaveCSS('display', 'table');
		const headings = await table.getByRole('columnheader').all();
		for (const heading of headings) {
			const bounds = await heading.boundingBox();
			expect(bounds!.height).toBeGreaterThan(16);
			expect(bounds!.width).toBeGreaterThan(16);
		}
		const cells = await table.locator('tbody tr').first().getByRole('cell').all();
		const positions = await Promise.all(cells.map((cell) => cell.boundingBox()));
		expect(
			Math.max(...positions.map((position) => position!.y)) -
				Math.min(...positions.map((position) => position!.y))
		).toBeLessThanOrEqual(1);
	});
}

for (const width of [320, 390, 1340]) {
	test(`setting checkboxes stay compact and aligned at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		await page.locator('#egg').click();
		await page.getByPlaceholder('Search eggs...').fill('Spikey');
		await page.getByRole('option', { name: 'Spikey Egg', exact: true }).click();
		const checkboxes = page.getByRole('checkbox');
		await expect(checkboxes).toHaveCount(3);
		for (const checkbox of await checkboxes.all()) {
			const bounds = await checkbox.boundingBox();
			expect(bounds!.width).toBeLessThanOrEqual(20);
			expect(bounds!.height).toBeLessThanOrEqual(20);
			await checkbox.check();
			await expect(checkbox).toBeChecked();
		}
		const label = await page.locator('label[for="board-game"]').boundingBox();
		const checkbox = await page.locator('#board-game').boundingBox();
		expect(
			Math.abs(label!.y + label!.height / 2 - (checkbox!.y + checkbox!.height / 2))
		).toBeLessThanOrEqual(1);
	});
}

test('long chances preserve digit groups and percentage values fit', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 900 });
	await page.goto('/');
	await page.locator('#egg').click();
	await page.getByPlaceholder('Search eggs...').fill('Hollygala');
	await page.getByRole('option', { name: 'Hollygala Egg', exact: true }).click();
	await page.getByRole('button', { name: 'XL', exact: true }).click();
	await page.getByRole('button', { name: 'Super Legendary', exact: true }).click();
	const table = page.getByRole('table', { name: 'Pet Chances' });
	expect(
		await table.evaluate((element) => {
			const walker = document.createTreeWalker(
				element.querySelector('tbody')!,
				NodeFilter.SHOW_TEXT
			);
			const broken: string[] = [];
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				for (const match of (node.textContent ?? '').matchAll(/\d+/g)) {
					const range = document.createRange();
					range.setStart(node, match.index);
					range.setEnd(node, match.index + match[0].length);
					if (range.getClientRects().length > 1) broken.push(match[0]);
				}
			}
			return broken;
		})
	).toEqual([]);
	await page.getByRole('button', { name: 'Pet table settings', exact: true }).click();
	await page.getByRole('radio', { name: 'Percent', exact: true }).click();
	await page.keyboard.press('Escape');
	for (const width of [320, 768, 1340]) {
		await page.setViewportSize({ width, height: 900 });
		expect(
			await table.evaluate(
				(element) => element.parentElement!.scrollWidth - element.parentElement!.clientWidth
			)
		).toBeLessThanOrEqual(1);
	}
});

test.describe('touch layouts', () => {
	test.use({ isMobile: true, hasTouch: true });

	for (const width of [320, 390]) {
		test(`calculator controls remain usable at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/');
			await expect(page.locator('#egg')).toBeVisible();
			expect(
				await page
					.locator('#world span')
					.first()
					.evaluate((label) => label.scrollWidth - label.clientWidth)
			).toBeLessThanOrEqual(1);
			await page.locator('#egg').click();
			await page.getByPlaceholder('Search eggs...').fill('Corrupt Dark Rift');
			await page.getByRole('option', { name: 'Corrupt Dark Rift Egg', exact: true }).click();
			await expect(page.locator('#egg')).toContainText('Corrupt Dark Rift Egg');
			expect(
				await page.locator('#egg').evaluate((button) => button.scrollWidth - button.clientWidth)
			).toBeLessThanOrEqual(1);

			await page.getByRole('tab', { name: 'Manual', exact: true }).click();
			await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();
			await page.locator('#luck').fill('-1');
			await expect(page.locator('#manual-input-error')).toHaveCount(0);
			await expect(page.locator('#luck')).toHaveAttribute('aria-invalid', 'true');
			await expect(page.locator('#luck')).not.toHaveAttribute(
				'aria-describedby',
				'manual-input-error'
			);
			await page.locator('#luck').fill('0');
			await expect(page.locator('#manual-input-error')).toHaveCount(0);
			await expect(page.getByRole('table', { name: 'Pet Chances' })).toBeVisible();
			await page.getByRole('tab', { name: 'Calculated', exact: true }).click();
			await expect(page.locator('#egg')).toBeVisible();
		});

		test(`all pet chances fit without sideways scrolling at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/');
			const table = page.getByRole('table', { name: 'Pet Chances' });
			await expect(table).toBeVisible();
			expect(
				await table.evaluate((element) => {
					const container = element.parentElement!;
					return container.scrollWidth - container.clientWidth;
				})
			).toBeLessThanOrEqual(1);
			const row = table.locator('tbody tr').first();
			await expect(row.getByRole('cell')).toHaveCount(5);
			const cells = await row.getByRole('cell').all();
			for (const cell of cells) {
				const bounds = await cell.boundingBox();
				expect(bounds).not.toBeNull();
				expect(bounds!.x).toBeGreaterThanOrEqual(0);
				expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
			}
			expect(
				await page.getByText('Eggs/second', { exact: true }).evaluate((label) => {
					const range = document.createRange();
					range.selectNodeContents(label);
					return range.getClientRects().length;
				})
			).toBe(1);
			const controls = await Promise.all(
				['XL', 'Super Legendary', 'Pet table filters', 'Pet table settings'].map((name) =>
					page.getByRole('button', { name, exact: true }).boundingBox()
				)
			);
			expect(controls.every((bounds) => bounds !== null)).toBe(true);
			const centers = controls.map((bounds) => bounds!.y + bounds!.height / 2);
			expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
			for (const bounds of controls) {
				expect(bounds!.x).toBeGreaterThanOrEqual(0);
				expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
			}
		});

		test(`account controls remain usable at ${width}px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/team-calculator');

			await page.getByRole('button', { name: 'Add account' }).click();
			await expect(page.locator('#account-1')).toBeVisible();
			await expect
				.poll(() =>
					page.evaluate(
						() => document.documentElement.scrollWidth - document.documentElement.clientWidth
					)
				)
				.toBeLessThanOrEqual(1);
		});
	}

	test('all team currencies and loaded pet details fit on a narrow phone', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await page.route('**/players/42', (route) =>
			route.fulfill({
				json: {
					profile: { user_id: 42, username: 'MobilePreview' },
					inventory: {
						data: {
							Pets: [
								{ Id: 'one', Name: 'King Doggy', XL: true, Shiny: true, Mythic: true },
								{
									Id: 'two',
									Name: 'King Doggy',
									Super: true,
									Enchants: [
										{ Id: 'super-bubble-plus', Level: 1 },
										{ Id: 'super-bubble-speed-plus', Level: 1 }
									]
								}
							],
							Teams: [{ Pets: ['one', 'two'] }]
						}
					}
				}
			})
		);
		await page.goto('/team-calculator');
		await page.locator('#account-0').fill('42');
		await page.getByRole('button', { name: 'Load inventories' }).click();
		const items = page.locator('[data-slot="item"]');
		await expect(items).toHaveCount(2);
		for (const item of await items.all()) {
			expect(
				await item.evaluate((element) => element.scrollWidth - element.clientWidth)
			).toBeLessThanOrEqual(1);
			const amountCenter = await item
				.getByRole('img', { name: 'Bubbles', exact: true })
				.evaluate((image) => {
					const bounds = image.closest('span')!.getBoundingClientRect();
					return bounds.y + bounds.height / 2;
				});
			for (const button of await item.getByRole('button').all()) {
				const bounds = await button.boundingBox();
				expect(Math.abs(amountCenter - (bounds!.y + bounds!.height / 2))).toBeLessThanOrEqual(1);
			}
		}
		for (const radio of await page.getByRole('radio').all()) {
			const bounds = await radio.boundingBox();
			expect(bounds).not.toBeNull();
			expect(bounds!.x).toBeGreaterThanOrEqual(0);
			expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
		}
		await page.getByRole('radio', { name: 'Candy Canes', exact: true }).click();
		await expect(page.getByRole('radio', { name: 'Candy Canes', exact: true })).toBeChecked();
	});

	test('mobile navigation reaches each page', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await page.goto('/');
		const logo = await page
			.getByRole('banner')
			.getByRole('link', { name: /Hatching Helper/ })
			.boundingBox();
		const navigation = await page.getByRole('navigation').boundingBox();
		expect(navigation!.y - (logo!.y + logo!.height)).toBeGreaterThanOrEqual(8);
		const links = await page.getByRole('navigation').getByRole('link').all();
		const positions = await Promise.all(links.map((link) => link.boundingBox()));
		expect(positions.every((position) => position !== null)).toBe(true);
		expect(
			Math.max(...positions.map((position) => position!.y + position!.height / 2)) -
				Math.min(...positions.map((position) => position!.y + position!.height / 2))
		).toBeLessThanOrEqual(1);

		await page.getByRole('link', { name: 'Team Calculator' }).click();
		await expect(page).toHaveURL(/\/team-calculator$/);
		await page.getByRole('link', { name: 'Macro', exact: true }).click();
		await expect(page).toHaveURL(/\/macro$/);
		await page.getByRole('link', { name: 'Hatching Calculator' }).click();
		await expect(page).toHaveURL(/\/$/);
	});
});
