import { expect, test } from '@playwright/test';

test('pet-table settings support keyboard dismissal and return focus', async ({ page }) => {
	await page.goto('/');
	const trigger = page.getByRole('button', { name: 'Pet table settings' });
	await trigger.click();

	const dialog = page.getByRole('dialog', { name: 'Pet table settings' });
	await expect(dialog).toBeVisible();
	const median = dialog.getByRole('radio', { name: 'Median', exact: true });
	await median.click();
	await expect(median).toBeChecked();

	await page.keyboard.press('Escape');
	await expect(dialog).not.toBeVisible();
	await expect(trigger).toBeFocused();
});
