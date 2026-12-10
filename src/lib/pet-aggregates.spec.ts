import { describe, expect, it } from 'vitest';
import type { PetResult } from './calc/types';
import {
	calculatePetAggregates,
	comparePetTableRows,
	sanitizePetAggregates
} from './pet-aggregates';

function pet(
	id: string,
	rarity: PetResult['rarity'],
	tags: string[] = [],
	chance = 0,
	variantChances: Partial<PetResult['variantChances']> = {},
	combos: Record<string, number> = {},
	baseChance = chance
): PetResult {
	return {
		id,
		name: id,
		rarity,
		tags,
		baseChance,
		chance,
		variantChances: { shiny: 0, mythic: 0, xl: 0, super: 0, ...variantChances },
		combos,
		trueLuck: 1
	};
}

describe('pet aggregates', () => {
	it('sums the displayed per-pet chances for each variant column', () => {
		const pets = [
			pet(
				'legendary-a',
				'legendary',
				[],
				0.2,
				{ super: 0.5 },
				{
					'xl-super': 0.002,
					'shiny-xl-super': 0.0002,
					'mythic-xl-super': 0.0004,
					'shiny-mythic-xl-super': 0.00004
				}
			),
			pet(
				'legendary-b',
				'legendary',
				[],
				0.4,
				{},
				{
					xl: 0.04,
					'shiny-xl': 0.004,
					'mythic-xl': 0.008,
					'shiny-mythic-xl': 0.0008
				}
			)
		];

		const [aggregate] = calculatePetAggregates(pets, ['legendary'], { xl: true, super: true });
		expect(aggregate).toMatchObject({
			id: 'legendary',
			chance: 0.042,
			shiny: 0.0042,
			mythic: 0.0084,
			shinyMythic: 0.00084
		});
		expect(aggregate.sortChance).toBeCloseTo(0.6);
	});

	it('sorts aggregates by base summed chance within their rarity tier, independent of variants', () => {
		const pets = [
			pet('legendary-a', 'legendary', [], 0.2, { super: 0.5 }, { 'xl-super': 0.01 }, 0.02),
			pet('legendary-b', 'legendary', [], 0.1, {}, { xl: 0.02 }, 0.01)
		];
		const sortedNames = (variants: { xl: boolean; super: boolean }) => {
			const [aggregate] = calculatePetAggregates(pets, ['legendary'], variants);
			return [
				...pets.map((pet) => ({ type: 'pet' as const, pet })),
				{ type: 'aggregate' as const, aggregate }
			]
				.toSorted(comparePetTableRows)
				.map((row) => (row.type === 'pet' ? row.pet.id : 'aggregate'));
		};

		for (const variants of [
			{ xl: false, super: false },
			{ xl: true, super: false },
			{ xl: false, super: true },
			{ xl: true, super: true }
		]) {
			expect(sortedNames(variants)).toEqual(['aggregate', 'legendary-a', 'legendary-b']);
		}
		const [base] = calculatePetAggregates(pets, ['legendary'], { xl: false, super: false });
		const [variants] = calculatePetAggregates(pets, ['legendary'], { xl: true, super: true });
		expect(base.sortChance).toBeCloseTo(0.3);
		expect(variants.sortChance).toBe(base.sortChance);
		expect(variants.chance).not.toBe(base.chance);
	});

	it('includes infinity pets in Celestial+ and suppresses duplicate sets at the lowest rarity', () => {
		const pets = [
			pet('infinity-a', 'secret', ['infinity'], 0.01),
			pet('infinity-b', 'secret', ['infinity'], 0.02)
		];

		expect(
			calculatePetAggregates(pets, ['infinity', 'celestial', 'secret'], { xl: false, super: false })
		).toMatchObject([{ id: 'secret', chance: 0.03 }]);
		expect(
			calculatePetAggregates(pets, ['infinity', 'celestial'], { xl: false, super: false }).map(
				(aggregate) => aggregate.id
			)
		).toEqual(['celestial']);
	});

	it('includes secret, celestial, infinity, and void according to rarity thresholds', () => {
		const pets = [
			pet('legendary', 'legendary', ['void'], 0.1),
			pet('secret', 'secret', [], 0.01),
			pet('celestial', 'secret', ['celestial'], 0.02),
			pet('infinity', 'secret', ['infinity'], 0.03),
			pet('void', 'secret', ['void'], 0.04)
		];

		const rows = calculatePetAggregates(pets, ['secret', 'celestial', 'infinity'], {
			xl: false,
			super: false
		});
		expect(rows.map((row) => row.id)).toEqual(['secret', 'celestial', 'infinity']);
		expect(rows[0].chance).toBeCloseTo(0.1);
		expect(rows[1].chance).toBeCloseTo(0.09);
		expect(rows[2].chance).toBeCloseTo(0.07);
	});

	it('deduplicates sets containing void at the lowest enabled threshold', () => {
		const pets = [
			pet('infinity', 'secret', ['infinity'], 0.03),
			pet('void', 'secret', ['void'], 0.04)
		];
		const rows = (selected: ('secret' | 'celestial' | 'infinity')[]) =>
			calculatePetAggregates(pets, selected, { xl: false, super: false });

		expect(rows(['secret', 'celestial', 'infinity']).map((row) => row.id)).toEqual(['secret']);
		expect(rows(['celestial', 'infinity']).map((row) => row.id)).toEqual(['celestial']);
		expect(rows(['infinity'])[0].chance).toBeCloseTo(0.07);
	});

	it('omits aggregates with fewer than two matching pets', () => {
		expect(
			calculatePetAggregates([pet('one-legendary', 'legendary')], ['legendary'], {
				xl: false,
				super: false
			})
		).toEqual([]);
	});

	it('sanitizes and deduplicates selected options', () => {
		expect(sanitizePetAggregates(['infinity', 'unknown', 'infinity', 1])).toEqual(['infinity']);
		expect(sanitizePetAggregates(null)).toEqual([]);
	});
});
