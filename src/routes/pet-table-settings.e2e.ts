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

test('session chance updates the results and remembers the chosen duration', async ({ page }) => {
	await page.goto('/');
	const settings = page.getByRole('button', { name: 'Pet table settings' });
	const dialog = page.getByRole('dialog', { name: 'Pet table settings' });
	const session = dialog.getByRole('radio', { name: 'Session chance' });
	const minutes = dialog.getByRole('spinbutton');
	const table = page.getByRole('table', { name: 'Pet Chances' });
	await settings.click();
	await session.click();
	await minutes.fill('0');
	await expect(minutes).toHaveAttribute('aria-invalid', 'true');
	await expect(minutes).toHaveAccessibleDescription(/.+/);
	await minutes.fill('1');
	await page.keyboard.press('Escape');
	const shortSession = await table.innerText();
	await settings.click();
	await minutes.fill('180');
	await minutes.fill('');
	await expect(minutes).toHaveValue('');
	await expect(minutes).toHaveAttribute('aria-invalid', 'true');
	await page.reload();
	await settings.click();
	await expect(minutes).toHaveValue('');
	await expect(minutes).toHaveAttribute('aria-invalid', 'true');
	await minutes.fill('180');
	await page.keyboard.press('Escape');
	await expect.poll(() => table.innerText()).not.toBe(shortSession);
	await page.reload();
	await settings.click();
	await expect(session).toBeChecked();
	await expect(minutes).toHaveValue('180');
});
