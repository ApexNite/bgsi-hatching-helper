import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PetTableSettings from '#lib/components/PetTableSettings.svelte';

test('opens settings and returns focus on Escape', async () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Settings content</p>' }));
	await render(PetTableSettings, { children });
	const trigger = page.getByRole('button', { name: 'Pet table settings' });
	await trigger.click();
	const content = page.getByRole('dialog', { name: 'Pet table settings' });
	await expect.element(content).toBeVisible();
	await expect.element(page.getByText('Settings content')).toBeVisible();

	await userEvent.keyboard('{Escape}');
	await expect.element(content).not.toBeInTheDocument();
	await expect.element(trigger).toHaveFocus();
});

test('renders supplied settings content', async () => {
	const children = createRawSnippet(() => ({ render: () => '<p>Custom settings</p>' }));
	await render(PetTableSettings, { children });
	await page.getByRole('button', { name: 'Pet table settings' }).click();
	await expect.element(page.getByText('Custom settings')).toBeVisible();
	await expect.element(page.getByText('No table settings available yet.')).not.toBeInTheDocument();
});
