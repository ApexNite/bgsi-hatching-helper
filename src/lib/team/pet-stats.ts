import petStats from '../assets/data/pet-stats.json';
import petStatRules from '../assets/data/pet-stat-rules.json';

export interface PetStatsDef {
	id: string;
	tier?: number;
	stats: Record<string, number>;
}

export type PetStatRules = typeof petStatRules;

export function loadPetStats(): { pets: PetStatsDef[]; rules: PetStatRules } {
	return { pets: petStats as PetStatsDef[], rules: petStatRules };
}
