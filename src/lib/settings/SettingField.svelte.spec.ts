import { createRawSnippet } from 'svelte';
import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { uiImage } from '#lib/images/assets.js';
import SettingField from './SettingField.svelte';

test('preserves supplied icons and the default placeholder', async () => {
	const children = createRawSnippet(() => ({ render: () => '<span></span>' }));
	const icon = uiImage('enchants');
	const { container, rerender } = await render(SettingField, {
		id: 'test',
		label: 'Test',
		children,
		icon,
		showPlaceholder: false
	});

	expect(container.querySelector('img')?.getAttribute('src')).toBe(icon.img.src);
	await rerender({ icon: undefined });
	expect(container.querySelector('img')).toBeNull();
	await rerender({ showPlaceholder: true });
	expect(container.querySelector('img')?.getAttribute('src')).toBe(
		uiImage('icon-placeholder').img.src
	);
});
