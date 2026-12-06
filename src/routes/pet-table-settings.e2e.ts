import { expect, test } from '@playwright/test';

test('settings popover is labelled, content-sized, and keeps its controls usable', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/');
	const trigger = page.getByRole('button', { name: 'Pet table settings' });
	await trigger.click();

	const dialog = page.getByRole('dialog', { name: 'Pet table settings' });
	const group = dialog.getByRole('group', { name: 'Hatching Time' });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('heading', { name: 'Pet table settings' })).toHaveCount(0);
	await expect(dialog.getByRole('heading', { name: 'Hatching Time' })).toBeVisible();
	await expect(group).toHaveAttribute('data-orientation', 'horizontal');
	const controls = group.getByRole('radio');
	await expect(controls).toHaveCount(4);
	const dimensions = await group.evaluate((element) => ({
		width: element.clientWidth,
		contentWidth: element.scrollWidth,
		tops: Array.from(element.children, (child) => child.getBoundingClientRect().top)
	}));
	expect(dimensions.width).toBe(dimensions.contentWidth);
	expect(new Set(dimensions.tops).size).toBe(1);
	const dialogWidth = (await dialog.boundingBox())!.width;
	expect(dialogWidth - dimensions.contentWidth).toBeLessThan(40);

	const mean = group.getByRole('radio', { name: 'Mean', exact: true });
	await mean.click();
	await expect(mean).toBeChecked();
	await mean.click();
	await expect(mean).not.toBeChecked();
	await page.keyboard.press('Escape');
	await expect(dialog).not.toBeVisible();
	await expect(trigger).toBeFocused();
});

test('settings controls remain accessible on a narrow screen', async ({ page }) => {
	await page.setViewportSize({ width: 240, height: 700 });
	await page.goto('/');
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	const dialog = page.getByRole('dialog', { name: 'Pet table settings' });
	const bounds = (await dialog.boundingBox())!;
	expect(bounds.x).toBeGreaterThanOrEqual(0);
	expect(bounds.x + bounds.width).toBeLessThanOrEqual(240);
	const group = dialog.getByRole('group', { name: 'Hatching Time' });
	const last = group.getByRole('radio', { name: '99%', exact: true });
	await last.click();
	await expect(last).toBeChecked();
	const visible = await group.evaluate((element) => {
		const groupBounds = element.getBoundingClientRect();
		const lastBounds = element.lastElementChild!.getBoundingClientRect();
		return lastBounds.left >= groupBounds.left && lastBounds.right <= groupBounds.right;
	});
	expect(visible).toBe(true);
});
