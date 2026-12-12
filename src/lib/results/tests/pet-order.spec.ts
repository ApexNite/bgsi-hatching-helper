import { describe, expect, it } from 'vitest';
import type { PetResult, Rarity } from '#lib/calc/index.js';
import { comparePets, petRarity } from '../pet-order.js';

function pet(id: string, rarity: Rarity, chance: number, tags: string[] = []) {
	return { id, rarity, chance, tags } satisfies Pick<
		PetResult,
		'id' | 'rarity' | 'chance' | 'tags'
	>;
}

describe('comparePets', () => {
	it('uses the same highest secret tier for display and ignores tags on other rarities', () => {
		expect(petRarity(pet('multi', 'secret', 1, ['infinity', 'void', 'celestial']))).toBe('void');
		expect(petRarity(pet('regular', 'secret', 1))).toBe('secret');
		expect(petRarity(pet('other', 'legendary', 1, ['void']))).toBe('legendary');
	});

	it('orders every rarity before considering chance', () => {
		const pets = [
			pet('secret', 'secret', 1),
			pet('epic', 'epic', 0.8),
			pet('common', 'common', 0.01),
			pet('legendary', 'legendary', 0.9),
			pet('rare', 'rare', 0.7),
			pet('unique', 'unique', 0.5)
		];
		expect(pets.toSorted(comparePets).map((pet) => pet.id)).toEqual([
			'common',
			'unique',
			'rare',
			'epic',
			'legendary',
			'secret'
		]);
	});

	it('uses the highest tag tier regardless of tag order', () => {
		const pets = [
			pet('void-multi', 'secret', 0.1, ['celestial', 'void', 'infinity']),
			pet('infinity-multi', 'secret', 0.9, ['celestial', 'infinity']),
			pet('void', 'secret', 0.2, ['void']),
			pet('celestial', 'secret', 0.01, ['celestial']),
			pet('infinity', 'secret', 0.8, ['infinity']),
			pet('void-first', 'secret', 0.3, ['void', 'infinity', 'celestial'])
		];
		expect(pets.toSorted(comparePets).map((pet) => pet.id)).toEqual([
			'celestial',
			'infinity-multi',
			'infinity',
			'void-first',
			'void',
			'void-multi'
		]);
	});

	it('returns zero for ties, preserving input order without mutating pets or tags', () => {
		const first = pet('z-first', 'secret', 0.1, ['infinity', 'celestial']);
		const second = pet('a-second', 'secret', 0.1, ['infinity']);
		const pets = [first, pet('regular', 'secret', 0.01), second];
		const before = structuredClone(pets);
		for (const pet of pets) {
			Object.freeze(pet.tags);
			Object.freeze(pet);
		}
		Object.freeze(pets);

		expect(comparePets(first, second)).toBe(0);
		const sorted = pets.toSorted(comparePets);
		expect(sorted.map((pet) => pet.id)).toEqual(['regular', 'z-first', 'a-second']);
		expect(sorted[1]).toBe(first);
		expect(sorted[2]).toBe(second);
		expect(pets).toEqual(before);
	});
});
