import { asset } from '$app/paths';

export type PetImageVariant = 'normal' | 'shiny' | 'mythic' | 'shiny-mythic';

export function petImagePath(petId: string, variant: PetImageVariant = 'normal'): string {
	return `/images/pets/${petId}/${variant}.webp`;
}

export function petImageVariant(variants: readonly string[]): PetImageVariant {
	const shiny = variants.includes('shiny');
	const mythic = variants.includes('mythic');
	if (shiny && mythic) return 'shiny-mythic';
	if (shiny) return 'shiny';
	if (mythic) return 'mythic';
	return 'normal';
}

export function petImageUrl(petId: string, variant: PetImageVariant = 'normal'): string {
	return asset(petImagePath(petId, variant) as Parameters<typeof asset>[0]);
}
