import { describe, expect, it } from 'vitest';
import type { PetResult, Rarity } from '#lib/calc/index.js';
import { comparePets, petRarity } from './pet-order.js';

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

	it('orders secret tiers before chance, with regular secrets first', () => {
		const pets = [
			pet('void', 'secret', 0.9, ['void']),
			pet('infinity', 'secret', 0.8, ['infinity']),
			pet('celestial', 'secret', 0.7, ['celestial']),
			pet('regular', 'secret', 0.001, ['no-mythic'])
		];
		expect(pets.toSorted(comparePets).map((pet) => pet.id)).toEqual([
			'regular',
			'celestial',
			'infinity',
			'void'
		]);
	});

	it.each([{ tags: [] }, { tags: ['celestial'] }, { tags: ['infinity'] }, { tags: ['void'] }])(
		'orders chance descending within secret tags $tags',
		({ tags }) => {
			const pets = [
				pet('rarest', 'secret', 1e-12, tags),
				pet('most-likely', 'secret', 1e-8, tags),
				pet('middle', 'secret', 1e-10, tags)
			];
			expect(pets.toSorted(comparePets).map((pet) => pet.id)).toEqual([
				'most-likely',
				'middle',
				'rarest'
			]);
		}
	);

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

	it.each(['common', 'unique', 'rare', 'epic', 'legendary'] as const)(
		'ignores secret tags on %s pets and orders by descending chance',
		(rarity) => {
			const pets = [
				pet('regular', rarity, 0.1),
				pet('void', rarity, 0.9, ['void']),
				pet('infinity', rarity, 0.7, ['infinity']),
				pet('celestial', rarity, 0.5, ['celestial'])
			];
			expect(pets.toSorted(comparePets).map((pet) => pet.id)).toEqual([
				'void',
				'infinity',
				'celestial',
				'regular'
			]);
		}
	);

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
