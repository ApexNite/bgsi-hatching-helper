import { RARITIES, type PetResult } from '#lib/calc/index.js';

type PetTier = Pick<PetResult, 'rarity' | 'tags'>;
type SortablePet = PetTier & Pick<PetResult, 'chance'>;

function secretTier(pet: PetTier): number {
	if (pet.rarity !== 'secret') return 0;
	if (pet.tags.includes('void')) return 3;
	if (pet.tags.includes('infinity')) return 2;
	if (pet.tags.includes('celestial')) return 1;
	return 0;
}

export function petRarity(pet: PetTier): PetResult['rarity'] | 'celestial' | 'infinity' | 'void' {
	return (['celestial', 'infinity', 'void'] as const)[secretTier(pet) - 1] ?? pet.rarity;
}

export function comparePets(a: SortablePet, b: SortablePet): number {
	return (
		RARITIES.indexOf(a.rarity) - RARITIES.indexOf(b.rarity) ||
		secretTier(a) - secretTier(b) ||
		b.chance - a.chance
	);
}
