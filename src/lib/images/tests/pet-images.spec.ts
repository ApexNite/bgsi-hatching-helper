import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import pets from '../../assets/data/pets.json';
import { loadGameData } from '../../calc';
import sourceIcons from '../source-icons.json';
import { petImagePath, petImageVariant, type PetImageVariant } from '../pet-images';

const VARIANTS: PetImageVariant[] = ['normal', 'shiny', 'mythic', 'shiny-mythic'];

describe('pet images', () => {
	it('names every image file after a known pet id', () => {
		const ids = new Set(pets.map((p) => p.id));
		for (const variant of VARIANTS) {
			const dir = new URL(`../../../../static/images/pets/${variant}/`, import.meta.url);
			for (const file of readdirSync(dir)) {
				expect(file).toMatch(/\.webp$/);
				expect(ids.has(file.replace(/\.webp$/, ''))).toBe(true);
			}
		}
	});

	it('maps calculator variants to image folders', () => {
		expect(petImageVariant(['shiny', 'mythic', 'xl'])).toBe('shiny-mythic');
		expect(petImageVariant(['xl'])).toBe('normal');
		expect(petImagePath('doggy', 'shiny')).toBe('/images/pets/shiny/doggy.webp');
	});

	it('only maps source icons for known sources', () => {
		const ids = new Set(loadGameData().sources.map((s) => s.id));
		for (const id of Object.keys(sourceIcons)) expect(ids.has(id)).toBe(true);
	});
});
