import { expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PetTableSettings from '#lib/components/PetTableSettings.svelte';
import { normalizeHatchTimeMode } from '#lib/hatch-time-options.js';
import { defaultSettings } from '#lib/settings/hatch-settings.js';

vi.mock('#lib/hatch-time-options.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/hatch-time-options.js')>();
	return { ...original, normalizeHatchTimeMode: vi.fn(original.normalizeHatchTimeMode) };
});

test('opens settings and returns focus on Escape', async () => {
	await render(PetTableSettings, { settings: defaultSettings() });
	const trigger = page.getByRole('button', { name: 'Pet table settings' });
	await trigger.click();
	const content = page.getByRole('dialog', { name: 'Pet table settings' });
	await expect.element(content).toBeVisible();
	await expect.element(page.getByRole('group', { name: 'Chance Display' })).toBeVisible();
	await expect.element(page.getByRole('group', { name: 'Hatching Time' })).toBeVisible();
	await expect.element(page.getByRole('group', { name: 'Aggregate Chances' })).toBeVisible();

	await userEvent.keyboard('{Escape}');
	await expect.element(content).not.toBeInTheDocument();
	await expect.element(trigger).toHaveFocus();
});

test('updates chance, hatch-time and aggregate settings', async () => {
	let settings = defaultSettings();
	settings.petAggregates = ['secret'];
	const { rerender } = await render(PetTableSettings, { settings });
	await page.getByRole('button', { name: 'Pet table settings' }).click();

	await page.getByText('Fraction').click();
	expect(settings.chanceDisplay).toBe('fraction');

	await page.getByText('Mean').click();
	expect(settings.petTable).toBe('mean');
	expect(normalizeHatchTimeMode).toHaveBeenCalledWith('mean');
	expect(normalizeHatchTimeMode('invalid')).toBe('');
	await page.getByText('Mean').click();
	expect(settings.petTable).toBe('mean');

	await page.getByText('Any Legendary').click();
	expect(settings.petAggregates).toEqual(['legendary', 'secret']);
	settings = { ...settings };
	await rerender({ settings });
	await page.getByText('Any Secret+').click();
	expect(settings.petAggregates).toEqual(['legendary']);
});
