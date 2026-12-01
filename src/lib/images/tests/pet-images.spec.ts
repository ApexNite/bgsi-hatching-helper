import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import pets from '../../assets/data/pets.json';
import { loadGameData } from '../../calc';
import sourceIcons from '../source-icons.json';
import { petImagePath, petImageVariant, type PetImageVariant } from '../pet-images';

const VARIANTS: PetImageVariant[] = ['normal', 'shiny', 'mythic', 'shiny-mythic'];

describe('pet images', () => {
	it('groups images by known pet id and variant', () => {
		const ids = new Set(pets.map((p) => p.id));
		const root = new URL('../../../../static/images/pets/', import.meta.url);
		for (const pet of readdirSync(root, { withFileTypes: true })) {
			expect(pet.isDirectory()).toBe(true);
			expect(ids.has(pet.name)).toBe(true);
			const dir = new URL(`${pet.name}/`, root);
			const files = readdirSync(dir, { withFileTypes: true });
			expect(files.length).toBeGreaterThan(0);
			for (const file of files) {
				expect(file.isFile()).toBe(true);
				expect(VARIANTS.map((variant) => `${variant}.webp`)).toContain(file.name);
			}
		}
	});

	it('maps calculator variants to pet image paths', () => {
		expect(petImageVariant(['shiny', 'mythic', 'xl'])).toBe('shiny-mythic');
		expect(petImageVariant(['xl'])).toBe('normal');
		expect(petImagePath('doggy', 'shiny')).toBe('/images/pets/doggy/shiny.webp');
		expect(petImagePath('king-doggy')).toBe('/images/pets/king-doggy/normal.webp');
	});

	it('only maps source icons for known sources', () => {
		const ids = new Set(loadGameData().sources.map((s) => s.id));
		for (const id of Object.keys(sourceIcons)) expect(ids.has(id)).toBe(true);
	});
});
