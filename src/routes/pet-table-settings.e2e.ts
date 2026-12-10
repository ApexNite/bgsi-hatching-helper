import { expect, test } from '@playwright/test';

for (const width of [1440, 240]) {
	test(`settings controls fit and remain usable at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		const trigger = page.getByRole('button', { name: 'Pet table settings' });
		await trigger.click();

		const dialog = page.getByRole('dialog', { name: 'Pet table settings' });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByRole('heading', { name: 'Pet table settings' })).toHaveCount(0);
		const dialogBounds = (await dialog.boundingBox())!;
		expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
		expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(width);
		expect(dialogBounds.width).toBeLessThanOrEqual(288);
		expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

		let hatchingTimeGroupWidth = 0;
		for (const [heading, role, labels] of [
			['Hatching Time', 'radio', ['Mean', 'Median', 'Range', '99%']],
			[
				'Aggregate Chances',
				'button',
				['Any Legendary', 'Any Secret+', 'Any Celestial+', 'Any Infinity+']
			]
		] as const) {
			const title = dialog.getByRole('heading', { name: heading });
			const group = dialog.getByRole('group', { name: heading });
			await expect(title).toBeVisible();
			await expect(group).toHaveAttribute('data-orientation', 'horizontal');
			const controls = group.getByRole(role);
			await expect(controls).toHaveCount(4);
			const groupBounds = (await group.boundingBox())!;
			const titleBounds = (await title.boundingBox())!;
			expect(titleBounds.y + titleBounds.height).toBeLessThanOrEqual(groupBounds.y);
			expect(dialogBounds.width - groupBounds.width).toBeLessThan(40);
			if (heading === 'Hatching Time') {
				hatchingTimeGroupWidth = groupBounds.width;
			} else {
				expect(groupBounds.width).toBeLessThanOrEqual(hatchingTimeGroupWidth);
				expect(dialogBounds.width).toBeLessThan(hatchingTimeGroupWidth + 40);
			}
			expect(await group.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
			const bounds = await controls.evaluateAll((elements) =>
				elements.map((element) => {
					const rect = element.getBoundingClientRect();
					return {
						x: rect.x,
						y: rect.y,
						right: rect.right,
						bottom: rect.bottom,
						overflow: element.scrollWidth - element.clientWidth
					};
				})
			);
			expect(bounds[1].x).toBeGreaterThan(bounds[0].x);
			expect(bounds[3].x).toBeGreaterThan(bounds[2].x);
			expect(bounds[1].y).toBeLessThan(bounds[0].bottom);
			expect(bounds[3].y).toBeLessThan(bounds[2].bottom);
			expect(bounds[2].y).toBeGreaterThanOrEqual(bounds[0].bottom);
			for (const [index, label] of labels.entries()) {
				const control = group.getByRole(role, { name: label, exact: true });
				await expect(control).toBeVisible();
				expect(bounds[index].x).toBeGreaterThanOrEqual(groupBounds.x);
				expect(bounds[index].right).toBeLessThanOrEqual(groupBounds.x + groupBounds.width);
				expect(bounds[index].bottom).toBeLessThanOrEqual(dialogBounds.y + dialogBounds.height);
				expect(bounds[index].overflow).toBe(0);
				await control.click();
				if (role === 'radio') await expect(control).toBeChecked();
				else await expect(control).toHaveAttribute('aria-pressed', 'true');
				await control.focus();
				await page.keyboard.press('Space');
				if (role === 'radio') await expect(control).not.toBeChecked();
				else await expect(control).toHaveAttribute('aria-pressed', 'false');
			}
		}
		await page.keyboard.press('Escape');
		await expect(dialog).not.toBeVisible();
		await expect(trigger).toBeFocused();
	});
}
