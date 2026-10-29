import { expect, test } from '@playwright/test';

test('serves optimized static pet images for every supported variant', async ({ page }) => {
	await page.goto('/');
	const dimensions = await page.evaluate(async () => {
		return Promise.all(
			['normal', 'shiny', 'mythic', 'shiny-mythic'].map(async (variant) => {
				const img = new Image();
				img.src = `images/pets/${variant}/king-doggy.webp`;
				await img.decode();
				return { width: img.naturalWidth, height: img.naturalHeight };
			})
		);
	});
	expect(dimensions).toEqual(Array(4).fill({ width: 128, height: 128 }));
});
