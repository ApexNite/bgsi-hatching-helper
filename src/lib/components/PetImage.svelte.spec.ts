import { expect, test } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PetImage from '#lib/components/PetImage.svelte';
import type { PetImageVariant } from '#lib/images/pet-images.js';
import '../../routes/layout.css';

test('matches the former team avatar size', async () => {
	const avatar = document.createElement('span');
	avatar.dataset.size = 'lg';
	avatar.className = 'relative flex size-12 rounded-md data-[size=lg]:size-10';
	document.body.append(avatar);
	try {
		const { container } = await render(PetImage, { petId: 'king-doggy' });
		const frame = container.querySelector<HTMLElement>('[data-slot="pet-image"]')!;
		const box = avatar.getBoundingClientRect();
		expect([box.width, box.height]).toEqual([40, 40]);
		expect(frame.getBoundingClientRect().width).toBe(box.width);
		expect(getComputedStyle(frame).borderRadius).toBe(getComputedStyle(avatar).borderRadius);
	} finally {
		avatar.remove();
	}
});

test.each([false, true])('restores the rounded frame in dark mode=%s', async (dark) => {
	document.documentElement.classList.toggle('dark', dark);
	try {
		const { container } = await render(PetImage, { petId: 'king-doggy' });
		const frame = container.querySelector<HTMLElement>('[data-slot="pet-image"]')!;
		frame.style.borderColor = 'var(--border)';
		const style = getComputedStyle(frame);
		const border = getComputedStyle(frame, '::after');
		const theme = getComputedStyle(document.documentElement);
		expect(style.borderRadius).toBe('8px');
		expect(style.backgroundColor).toBe(theme.getPropertyValue('--muted').trim());
		expect(border.borderTopWidth).toBe('1px');
		expect(border.borderTopStyle).toBe('solid');
		expect(border.borderTopColor).toBe(style.borderTopColor);
		expect(border.borderRadius).toBe(style.borderRadius);
		expect(border.mixBlendMode).toBe(dark ? 'lighten' : 'darken');
		expect(border.pointerEvents).toBe('none');
	} finally {
		document.documentElement.classList.remove('dark');
	}
});

test.each([
	{ super: false, xl: false },
	{ super: true, xl: false },
	{ super: false, xl: true },
	{ super: true, xl: true }
])('keeps a square frame with Super=$super and XL=$xl', async (options) => {
	const { container } = await render(PetImage, { petId: 'king-doggy', ...options });
	const frame = container.querySelector<HTMLElement>('[data-slot="pet-image"]')!;
	const art = frame.querySelector<HTMLImageElement>('[data-slot="pet-artwork"]')!;
	const badge = frame.querySelector<HTMLImageElement>('[data-slot="pet-super-badge"]');

	await expect.poll(() => art.complete && art.naturalWidth > 0).toBe(true);
	expect(new URL(art.src).pathname).toBe('/images/pets/normal/king-doggy.webp');
	expect(art.alt).toBe('');
	expect(art.loading).toBe('lazy');
	expect(frame.getAttribute('aria-hidden')).toBe('true');
	expect(getComputedStyle(frame).overflow).toBe('hidden');
	expect(getComputedStyle(art).objectFit).toBe('contain');
	const box = frame.getBoundingClientRect();
	const artwork = art.getBoundingClientRect();
	expect([box.width, box.height]).toEqual([40, 40]);
	expect([artwork.width, artwork.height]).toEqual(options.xl ? [80, 80] : [40, 40]);
	expect(artwork.x + artwork.width / 2).toBe(box.x + box.width / 2);
	expect(artwork.y + artwork.height / 2).toBe(box.y + box.height / 2);
	expect(Boolean(badge)).toBe(options.super);
	if (badge) {
		await expect.poll(() => badge.complete && badge.naturalWidth > 0).toBe(true);
		const star = badge.getBoundingClientRect();
		expect([star.width, star.height]).toEqual([16, 16]);
		expect([star.right, star.bottom]).toEqual([box.right, box.bottom]);
		expect(getComputedStyle(badge).transform).toBe('none');
		expect(badge.alt).toBe('');
		expect(badge.loading).toBe('lazy');
	}
});

test('reactively preserves every variant path and updates Super/XL', async () => {
	const { container, rerender } = await render(PetImage, { petId: 'king-doggy' });
	for (const variant of ['normal', 'shiny', 'mythic', 'shiny-mythic'] as PetImageVariant[]) {
		await rerender({ variant, super: true, xl: true });
		const art = container.querySelector<HTMLImageElement>('[data-slot="pet-artwork"]')!;
		expect(new URL(art.src).pathname).toBe(`/images/pets/${variant}/king-doggy.webp`);
		await expect.poll(() => art.complete && art.naturalWidth > 0).toBe(true);
		expect(art.getBoundingClientRect().width).toBe(80);
		expect(container.querySelector('[data-slot="pet-super-badge"]')).not.toBeNull();
	}
	await rerender({ petId: 'doggy', variant: 'shiny', super: false, xl: false });
	const art = container.querySelector<HTMLImageElement>('[data-slot="pet-artwork"]')!;
	expect(new URL(art.src).pathname).toBe('/images/pets/shiny/doggy.webp');
	expect(art.getBoundingClientRect().width).toBe(40);
	expect(container.querySelector('[data-slot="pet-super-badge"]')).toBeNull();
});

test.each(['', 'MP'])(
	'keeps missing artwork contained with fallback "%s" and recovers',
	async (fallback) => {
		const { container, rerender } = await render(PetImage, {
			petId: 'missing-pet-image',
			fallback
		});
		const frame = container.querySelector<HTMLElement>('[data-slot="pet-image"]')!;
		const art = frame.querySelector<HTMLImageElement>('[data-slot="pet-artwork"]')!;
		await expect.poll(() => art.hidden).toBe(true);
		expect(frame.textContent?.trim()).toBe(fallback);
		expect(frame.getBoundingClientRect().width).toBe(40);
		if (fallback) {
			const placeholder = frame.querySelector<HTMLElement>('.fallback')!;
			expect(getComputedStyle(placeholder).color).toBe(
				getComputedStyle(document.documentElement).getPropertyValue('--muted-foreground').trim()
			);
		}

		await rerender({ petId: 'king-doggy' });
		await expect.poll(() => art.complete && art.naturalWidth > 0).toBe(true);
		expect(art.hidden).toBe(false);
		await expect.poll(() => frame.textContent?.trim()).toBe('');
	}
);
