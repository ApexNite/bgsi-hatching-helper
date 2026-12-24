import type { PetResult } from '#lib/calc/types.js';
import { comparePets, petRarity } from './pet-order';

export const PET_AGGREGATE_OPTIONS = [
	'legendary',
	'secret',
	'celestial',
	'infinity',
	'void'
] as const;
export type PetAggregateId = (typeof PET_AGGREGATE_OPTIONS)[number];

export interface PetAggregate {
	id: PetAggregateId;
	sortChance: number;
	chance: number;
	shiny: number;
	mythic: number;
	shinyMythic: number;
}

export type PetTableRow =
	{ type: 'pet'; pet: PetResult } | { type: 'aggregate'; aggregate: PetAggregate };

function matchesAggregate(pet: PetResult, id: PetAggregateId): boolean {
	const rarity = petRarity(pet);
	switch (id) {
		case 'legendary':
			return rarity === 'legendary';
		case 'secret':
			return pet.rarity === 'secret';
		case 'celestial':
			return rarity === 'celestial' || rarity === 'infinity' || rarity === 'void';
		case 'infinity':
			return rarity === 'infinity' || rarity === 'void';
		case 'void':
			return rarity === 'void';
	}
}

export function sanitizePetAggregates(value: unknown): PetAggregateId[] {
	if (!Array.isArray(value)) return [];
	return PET_AGGREGATE_OPTIONS.filter((id) => value.includes(id));
}

export function calculatePetAggregates(
	pets: PetResult[],
	selected: readonly PetAggregateId[],
	variants: { xl: boolean; super: boolean }
): PetAggregate[] {
	const selectedIds = new Set(selected);
	const seenSets = new Set<string>();
	const aggregates: PetAggregate[] = [];

	for (const id of PET_AGGREGATE_OPTIONS) {
		if (!selectedIds.has(id)) continue;
		const members = pets.filter(
			(pet) =>
				matchesAggregate(pet, id) &&
				(id !== 'legendary' || !variants.super || pet.variantChances.super > 0)
		);
		if (members.length < 2) continue;

		const signature = members
			.map((pet) => pet.id)
			.toSorted()
			.join('\0');
		if (seenSets.has(signature)) continue;
		seenSets.add(signature);

		const total: PetAggregate = {
			id,
			sortChance: 0,
			chance: 0,
			shiny: 0,
			mythic: 0,
			shinyMythic: 0
		};
		for (const pet of members) {
			if (id !== 'legendary' || !variants.super || pet.variantChances.super > 0)
				total.sortChance += pet.chance;
			const isSuper = variants.super && (id === 'legendary' || pet.variantChances.super > 0);
			const suffix = `${variants.xl ? '-xl' : ''}${isSuper ? '-super' : ''}`;
			total.chance += suffix ? (pet.combos[suffix.slice(1)] ?? 0) : pet.chance;
			total.shiny += pet.combos[`shiny${suffix}`] ?? 0;
			total.mythic += pet.combos[`mythic${suffix}`] ?? 0;
			total.shinyMythic += pet.combos[`shiny-mythic${suffix}`] ?? 0;
		}
		aggregates.push(total);
	}

	return aggregates;
}

export function comparePetTableRows(a: PetTableRow, b: PetTableRow): number {
	const sortablePet = (row: PetTableRow) => {
		if (row.type === 'pet') return row.pet;
		const { id } = row.aggregate;
		const rarity: PetResult['rarity'] = id === 'legendary' ? 'legendary' : 'secret';
		const tags =
			id === 'celestial'
				? ['celestial']
				: id === 'infinity'
					? ['infinity']
					: id === 'void'
						? ['void']
						: [];
		return {
			rarity,
			tags,
			chance: row.aggregate.sortChance
		};
	};

	return comparePets(sortablePet(a), sortablePet(b));
}
