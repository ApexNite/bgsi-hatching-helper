import { findPetByName, type TeamPet } from './evaluation';

export interface RawPet {
	Id: string;
	Name: string;
	Amount?: number;
	Shiny?: boolean;
	Mythic?: boolean;
	XL?: boolean;
	Super?: boolean;
	XP?: number;
	Enchants?: { Id: string; Level?: number }[];
}

export interface RawInventory {
	Pets?: RawPet[];
	Teams?: { Name?: string; Pets?: string[] }[];
}

export interface ParsedInventory {
	pets: TeamPet[];
	largestTeam: number;
	unknownNames: string[];
}

export function parseInventory(account: string, data: RawInventory): ParsedInventory {
	const out: TeamPet[] = [];
	const unknown = new Set<string>();
	for (const raw of data.Pets ?? []) {
		const def = findPetByName(raw.Name);
		if (!def) {
			unknown.add(raw.Name);
			continue;
		}
		out.push({
			key: `${account}:${raw.Id}`,
			uid: raw.Id,
			account,
			petId: def.id,
			name: def.name,
			rarity: def.rarity,
			amount: Math.max(1, raw.Amount ?? 1),
			shiny: !!raw.Shiny,
			mythic: !!raw.Mythic,
			xl: !!raw.XL,
			super: !!raw.Super,
			enchants: (raw.Enchants ?? []).map((e) => ({ id: e.Id, level: e.Level ?? 1 }))
		});
	}

	const teams = data.Teams ?? [];
	return {
		pets: out,
		largestTeam: Math.max(0, ...teams.map((t) => t.Pets?.length ?? 0)),
		unknownNames: [...unknown]
	};
}
