import { describe, expect, it } from 'vitest';
import type { PetResult } from '#lib/calc/types.js';
import { calculatePetAggregates, comparePetTableRows } from '../pet-aggregates';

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
	it('sums only super legendary chances when the super variant is selected', () => {
		const pets = [
			pet(
				'legendary-a',
				'legendary',
				[],
				0.2,
				{ super: 0.5 },
				{
					super: 0.01,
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
				{ super: 0.5 },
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
			chance: 0.002,
			shiny: 0.0002,
			mythic: 0.0004,
			shinyMythic: 0.00004
		});
		expect(aggregate.sortChance).toBeCloseTo(0.6);

		const [withoutXl] = calculatePetAggregates(pets, ['legendary'], { xl: false, super: true });
		expect(withoutXl.chance).toBe(0.01);
		const [withoutSuper] = calculatePetAggregates(pets, ['legendary'], {
			xl: true,
			super: false
		});
		expect(withoutSuper.chance).toBeCloseTo(0.04);
	});

	it('sorts the super legendary aggregate among pets by its eligible members', () => {
		const pets = [
			pet('regular', 'legendary', [], 0.5),
			pet('super-a', 'legendary', [], 0.08, { super: 0.5 }, { 'xl-super': 0.01 }),
			pet('super-b', 'legendary', [], 0.04, { super: 0.5 }, { 'xl-super': 0.005 })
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

		for (const xl of [false, true]) {
			expect(sortedNames({ xl, super: false })).toEqual([
				'aggregate',
				'regular',
				'super-a',
				'super-b'
			]);
			expect(sortedNames({ xl, super: true })).toEqual([
				'regular',
				'aggregate',
				'super-a',
				'super-b'
			]);
		}
		const [base] = calculatePetAggregates(pets, ['legendary'], { xl: false, super: false });
		const [superAggregate] = calculatePetAggregates(pets, ['legendary'], {
			xl: true,
			super: true
		});
		expect(base.sortChance).toBeCloseTo(0.62);
		expect(superAggregate.sortChance).toBeCloseTo(0.12);
	});

	it('includes secret, celestial, infinity, and void according to rarity thresholds', () => {
		const pets = [
			pet('legendary', 'legendary', ['void'], 0.1),
			pet('secret', 'secret', [], 0.01),
			pet('celestial', 'secret', ['celestial'], 0.02),
			pet('infinity', 'secret', ['infinity'], 0.03),
			pet('void-a', 'secret', ['void'], 0.04),
			pet('void-b', 'secret', ['void'], 0.05)
		];

		const rows = calculatePetAggregates(pets, ['secret', 'celestial', 'infinity', 'void'], {
			xl: false,
			super: false
		});
		expect(rows.map((row) => row.id)).toEqual(['secret', 'celestial', 'infinity', 'void']);
		expect(rows[0].chance).toBeCloseTo(0.15);
		expect(rows[1].chance).toBeCloseTo(0.14);
		expect(rows[2].chance).toBeCloseTo(0.12);
		expect(rows[3].chance).toBeCloseTo(0.09);
		const superRows = calculatePetAggregates(pets, ['secret', 'celestial', 'infinity', 'void'], {
			xl: false,
			super: true
		});
		expect(superRows.map((row) => row.sortChance)).toEqual(rows.map((row) => row.sortChance));
	});

	it('deduplicates sets containing void at the lowest enabled threshold', () => {
		const pets = [
			pet('infinity', 'secret', ['infinity'], 0.03),
			pet('void', 'secret', ['void'], 0.04)
		];
		const rows = (selected: ('secret' | 'celestial' | 'infinity' | 'void')[]) =>
			calculatePetAggregates(pets, selected, { xl: false, super: false });

		expect(rows(['secret', 'celestial', 'infinity']).map((row) => row.id)).toEqual(['secret']);
		expect(rows(['celestial', 'infinity']).map((row) => row.id)).toEqual(['celestial']);
		expect(rows(['infinity'])[0].chance).toBeCloseTo(0.07);
	});

	it('sums and sorts an exact void aggregate', () => {
		const pets = [
			pet('void-a', 'secret', ['void'], 0.04),
			pet('void-b', 'secret', ['void'], 0.02),
			pet('infinity', 'secret', ['infinity'], 0.03)
		];

		const [aggregate] = calculatePetAggregates(pets, ['void'], {
			xl: false,
			super: false
		});
		expect(aggregate).toMatchObject({ id: 'void', chance: 0.06, sortChance: 0.06 });

		const sorted = [
			...pets.map((pet) => ({ type: 'pet' as const, pet })),
			{ type: 'aggregate' as const, aggregate }
		]
			.toSorted(comparePetTableRows)
			.map((row) => (row.type === 'pet' ? row.pet.id : 'aggregate'));
		expect(sorted).toEqual(['infinity', 'aggregate', 'void-a', 'void-b']);
	});

	it('omits aggregates with fewer than two matching pets', () => {
		expect(
			calculatePetAggregates([pet('one-legendary', 'legendary')], ['legendary'], {
				xl: false,
				super: false
			})
		).toEqual([]);
	});

	it('requires two eligible super legendary pets for a super aggregate', () => {
		const pets = [
			pet('super-legendary', 'legendary', [], 0.1, { super: 0.5 }, { super: 0.02 }),
			pet('regular-legendary', 'legendary', [], 0.2)
		];

		expect(calculatePetAggregates(pets, ['legendary'], { xl: false, super: true })).toEqual([]);
		expect(calculatePetAggregates(pets, ['legendary'], { xl: false, super: false })).toHaveLength(
			1
		);
	});
});
