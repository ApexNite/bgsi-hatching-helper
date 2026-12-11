import { expect, test } from '@playwright/test';

test('shows pet names and variant/enchant badges while hiding estimates', async ({ page }) => {
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'TeamTest' },
				inventory: {
					data: {
						Pets: [
							{ Id: 'normal', Name: 'King Doggy', XL: true, Shiny: true, Mythic: true },
							{
								Id: 'super',
								Name: 'King Doggy',
								Super: true,
								Enchants: [
									{ Id: 'super-bubble-plus', Level: 1 },
									{ Id: 'super-bubble-speed-plus', Level: 1 }
								]
							}
						],
						Teams: [{ Pets: ['normal', 'super'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();

	const best = page
		.getByText('Best Team', { exact: true })
		.locator('xpath=ancestor::*[@data-slot="card"][1]');
	const items = best.locator('[data-slot="item"]');
	await expect(items.locator('[data-slot="item-title"]')).toHaveText(['King Doggy', 'King Doggy']);
	await expect(items.nth(0).locator('[data-slot="pet-artwork"]')).toHaveAttribute(
		'src',
		'/images/pets/king-doggy/shiny-mythic.webp'
	);
	await expect(items.nth(0).locator('[data-slot="pet-artwork"]')).toHaveCSS(
		'transform',
		'matrix(2, 0, 0, 2, 0, 0)'
	);
	await expect(items.nth(0).locator('[data-slot="pet-super-badge"]')).toHaveCount(0);
	await expect(items.nth(1).locator('[data-slot="pet-artwork"]')).toHaveAttribute(
		'src',
		'/images/pets/king-doggy/normal.webp'
	);
	await expect(items.nth(1).locator('[data-slot="pet-artwork"]')).toHaveCSS('transform', 'none');
	await expect(items.nth(1).locator('[data-slot="pet-super-badge"]')).toBeVisible();
	await expect(items.locator('[data-slot="item-description"]')).toHaveCount(0);
	await expect(items.nth(0).locator('[data-slot="badge"]')).toHaveText([
		'Shiny',
		'Mythic',
		'XL',
		'Determination',
		'Bubbler V'
	]);
	await expect(items.nth(1).locator('[data-slot="badge"]')).toHaveText([
		'Super',
		'Bubble Machine+',
		'Faster Bubbling+'
	]);
	await expect(
		items.nth(0).locator('[data-badge-group="variants"] [data-slot="badge"]')
	).toHaveText(['Shiny', 'Mythic', 'XL']);
	await expect(
		items.nth(0).locator('[data-badge-group="enchants"] [data-slot="badge"]')
	).toHaveText(['Determination', 'Bubbler V']);
	await expect(
		items.nth(1).locator('[data-badge-group="variants"] [data-slot="badge"]')
	).toHaveText(['Super']);
	await expect(
		items.nth(1).locator('[data-badge-group="enchants"] [data-slot="badge"]')
	).toHaveText(['Bubble Machine+', 'Faster Bubbling+']);
	for (const [name, color] of [
		['Determination', 'rgb(255, 0, 0)'],
		['Bubbler V', 'rgb(255, 133, 212)'],
		['Bubble Machine+', 'rgb(170, 121, 255)'],
		['Faster Bubbling+', 'rgb(255, 133, 212)']
	]) {
		await expect(items.getByText(name, { exact: true })).toHaveCSS('color', color);
	}
	const header = best.locator('[data-slot="card-header"]');
	await expect(header).not.toContainText('Bubbles per blow');
	await expect(header).not.toContainText('Bubbles per second');
	await expect(page.getByText('2 pets', { exact: true })).toHaveCount(0);
	await expect(best.getByText('+80,438', { exact: true })).toBeVisible();

	const badges = page.locator('[data-slot="badge"]');
	await expect(badges.filter({ hasText: /^Determination$/ })).toHaveCount(1);
	await expect(badges.filter({ hasText: /^Bubbler V$/ })).toHaveCount(1);
	await expect(badges.filter({ hasText: /^Bubble Machine\+$/ })).toHaveCount(1);
	await expect(badges.filter({ hasText: /^Faster Bubbling\+$/ })).toHaveCount(1);
	await expect(badges.filter({ hasText: /^Bubble speed/ })).toHaveCount(1);
	await expect(badges.filter({ hasText: /^(Team Up x|Super bubble|2 pets$|Secret$)/ })).toHaveCount(
		0
	);

	await expect(best.getByRole('alert')).toHaveCount(0);

	await page.setViewportSize({ width: 1920, height: 1080 });
	const pageBox = await page.locator('div.mx-auto.grid.w-full').boundingBox();
	expect(pageBox).not.toBeNull();
	expect(pageBox!.width).toBeGreaterThan(1800);

	await page.setViewportSize({ width: 390, height: 844 });
	await expect(items.first()).toBeVisible();
	for (const item of await items.all()) {
		const variants = await item.locator('[data-badge-group="variants"]').boundingBox();
		const enchants = await item.locator('[data-badge-group="enchants"]').boundingBox();
		expect(variants).not.toBeNull();
		expect(enchants).not.toBeNull();
		expect(enchants!.y).toBeGreaterThanOrEqual(variants!.y + variants!.height);
	}
	expect(
		await best.evaluate(
			(card) =>
				card.scrollWidth <= card.clientWidth &&
				card.getBoundingClientRect().right <= window.innerWidth
		)
	).toBe(true);

	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await expect(header).not.toContainText('Team total');
	await expect(header).not.toContainText('Bubbles per second');
	await expect(header).not.toContainText('Bubble speed');
});

test('omits the variant row for a normal pet', async ({ page }) => {
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'NormalPet' },
				inventory: {
					data: {
						Pets: [{ Id: 'normal', Name: 'King Doggy' }],
						Teams: [{ Pets: ['normal'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();
	const item = page.locator('[data-slot="item"]');
	await expect(item).toHaveCount(1);
	await expect(item.locator('[data-slot="pet-artwork"]')).toHaveAttribute(
		'src',
		'/images/pets/king-doggy/normal.webp'
	);
	await expect(item.locator('[data-slot="pet-artwork"]')).toHaveCSS('object-fit', 'contain');
	await expect(item.locator('[data-slot="pet-artwork"]')).toHaveCSS('transform', 'none');
	await expect(item.locator('[data-slot="pet-super-badge"]')).toHaveCount(0);
	await expect(item.locator('[data-badge-group="variants"]')).toHaveCount(0);
	await expect(item.locator('[data-badge-group="enchants"] [data-slot="badge"]')).toHaveText([
		'Determination'
	]);
});

test('locking an equally valued pet keeps its displayed position', async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem('team-calculator', JSON.stringify({ queries: ['42', '43'] }))
	);
	await page.route('**/players/*', (route) => {
		const id = route.request().url().split('/').pop()!;
		return route.fulfill({
			json: {
				profile: { user_id: Number(id), username: `Player${id}` },
				inventory: {
					data: {
						Pets: [{ Id: 'regular', Name: 'King Doggy' }],
						Teams: [{ Pets: ['regular', 'regular'] }]
					}
				}
			}
		});
	});
	await page.goto('/team-calculator');
	const items = page.locator('[data-slot="item"]');
	const names = items.locator('[data-slot="item-description"]');
	await expect(names).toHaveText(['@Player42', '@Player43']);
	await items.nth(1).getByRole('button', { name: 'Lock King Doggy for Bubbles' }).click();
	await expect(names).toHaveText(['@Player42', '@Player43']);
	await expect(
		items.nth(1).getByRole('button', { name: 'Unlock King Doggy for Bubbles' })
	).toHaveAttribute('aria-pressed', 'true');
	await items.nth(1).getByRole('button', { name: 'Unlock King Doggy for Bubbles' }).click();
	await expect(names).toHaveText(['@Player42', '@Player43']);
});

test('keeps locks and ignored pets per currency and resets ignores', async ({ page }) => {
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'TeamConstraints' },
				inventory: {
					data: {
						Pets: [
							{ Id: 'regular', Name: 'King Doggy' },
							{ Id: 'shiny', Name: 'King Doggy', Shiny: true }
						],
						Teams: [{ Pets: ['regular', 'shiny'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();

	const best = page
		.getByText('Best Team', { exact: true })
		.locator('xpath=ancestor::*[@data-slot="card"][1]');
	const items = best.locator('[data-slot="item"]');
	await expect(items).toHaveCount(2);
	const reset = page.getByRole('button', { name: 'Reset ignored pets (0)' });
	await expect(reset).toBeDisabled();
	await expect(reset.locator('svg')).toHaveCount(1);
	await expect(reset).toHaveText('');
	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 900 });
		const inputBox = await page.locator('#equips').boundingBox();
		const resetBox = await reset.boundingBox();
		expect(inputBox).not.toBeNull();
		expect(resetBox).not.toBeNull();
		expect(resetBox!.y).toBeGreaterThanOrEqual(inputBox!.y);
		expect(resetBox!.y + resetBox!.height).toBeLessThanOrEqual(inputBox!.y + inputBox!.height);
		expect(resetBox!.width).toBeLessThanOrEqual(32);
	}
	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await expect(items).toHaveCount(2);
	await items.nth(1).getByRole('button', { name: 'Lock King Doggy for Coins' }).click();
	await expect(
		items.nth(1).getByRole('button', { name: 'Unlock King Doggy for Coins' })
	).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('radio', { name: 'Gems', exact: true }).click();
	await expect(items.getByRole('button', { name: 'Lock King Doggy for Gems' })).toHaveCount(1);
	await items.first().getByRole('button', { name: 'Ignore King Doggy for Gems' }).click();
	await expect(items).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Reset ignored pets (1)' })).toBeEnabled();

	await page.reload();
	await expect(page.getByRole('button', { name: 'Reset ignored pets (1)' })).toBeEnabled();
	await expect(items).toHaveCount(0);
	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await expect(items).toHaveCount(2);
	await expect(page.getByRole('button', { name: 'Reset ignored pets (0)' })).toBeDisabled();
	await page.getByRole('radio', { name: 'Gems', exact: true }).click();
	await page.getByRole('button', { name: 'Reset ignored pets (1)' }).click();
	await expect(items).toHaveCount(1);

	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await expect(items.getByRole('button', { name: 'Unlock King Doggy for Coins' })).toHaveCount(1);
	await items.getByRole('button', { name: 'Unlock King Doggy for Coins' }).click();
	await page.getByRole('radio', { name: 'Gems', exact: true }).click();
	await expect(items).toHaveCount(2);
	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await items.nth(1).getByRole('button', { name: 'Lock King Doggy for Coins' }).click();
	await page.reload();
	await expect(items).toHaveCount(2);
	await expect(items.getByRole('button', { name: 'Unlock King Doggy for Coins' })).toHaveCount(1);
});

test('invalid saved locks do not inflate equips or lock the same pet twice', async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem(
			'team-calculator',
			JSON.stringify({
				queries: ['42'],
				stat: 'Gems',
				equips: 1,
				constraints: {
					Coins: { locked: ['42:regular'], ignored: [] },
					Gems: {
						locked: [...Array.from({ length: 150 }, (_, i) => `gone:${i}`), '42:regular'],
						ignored: []
					}
				}
			})
		);
	});
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'SavedConstraints' },
				inventory: {
					data: {
						Pets: [
							{ Id: 'regular', Name: 'King Doggy' },
							{ Id: 'shiny', Name: 'King Doggy', Shiny: true }
						],
						Teams: [{ Pets: ['regular'] }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await expect(page.locator('[data-slot="item"]')).toHaveCount(1);
	await expect(page.locator('#equips')).toHaveValue('1');
	await expect(page.getByRole('button', { name: 'Lock King Doggy for Gems' })).toBeEnabled();
	await page.getByRole('button', { name: 'Lock King Doggy for Gems' }).click();
	await expect(page.getByRole('button', { name: 'Unlock King Doggy for Gems' })).toBeVisible();
	await page.getByRole('radio', { name: 'Coins', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Unlock King Doggy for Coins' })).toBeVisible();
});

test('switches stats promptly with a large stacked inventory', async ({ page }) => {
	await page.route('**/players/42', (route) =>
		route.fulfill({
			json: {
				profile: { user_id: 42, username: 'LargeInventory' },
				inventory: {
					data: {
						Pets: [
							...Array.from({ length: 4000 }, (_, i) => ({
								Id: `weak-${i}`,
								Name: 'Emerald Golem',
								Amount: 30_000
							})),
							{
								Id: 'strong',
								Name: 'King Doggy',
								XL: true,
								Shiny: true,
								Mythic: true,
								Amount: 15
							}
						],
						Teams: [{ Pets: Array(15).fill('strong') }]
					}
				}
			}
		})
	);
	await page.goto('/team-calculator');
	await page.locator('#account-0').fill('42');
	await page.getByRole('button', { name: 'Load inventories' }).click();
	await expect(page.locator('[data-slot="item-title"]')).toHaveCount(15);

	for (const stat of ['Coins', 'Gems', 'Tickets', 'Pearls', 'Candycanes', 'Iceshards', 'Bubbles']) {
		const elapsed = await page
			.getByRole('radio', { name: stat, exact: true })
			.evaluate(async (button) => {
				const start = performance.now();
				(button as HTMLButtonElement).click();
				await new Promise<void>((resolve) =>
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
				);
				return performance.now() - start;
			});
		await expect(page.getByRole('radio', { name: stat, exact: true })).toBeChecked();
		expect(elapsed, `${stat} switch should render within 250ms`).toBeLessThan(250);
	}
});
