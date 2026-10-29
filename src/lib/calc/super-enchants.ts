import type { SuperEnchantDef } from './types';

export interface SuperEnchantChance {
	firstSlot: number;
	anySlot: number;
}

export function superEnchantChances(
	enchants: SuperEnchantDef[],
	pet: { shiny: boolean }
): Record<string, SuperEnchantChance> {
	const total = enchants.reduce((a, e) => a + e.weight, 0);
	const familyWeight = new Map<string, number>();
	for (const e of enchants)
		familyWeight.set(e.family, (familyWeight.get(e.family) ?? 0) + e.weight);

	const out: Record<string, SuperEnchantChance> = {};
	for (const e of enchants) {
		const firstSlot = e.weight / total;
		let second = 0;
		if (pet.shiny) {
			for (const first of enchants) {
				if (first.family === e.family) continue;
				second += (first.weight / total) * (e.weight / (total - familyWeight.get(first.family)!));
			}
		}
		out[e.id] = { firstSlot, anySlot: firstSlot + second };
	}
	return out;
}
