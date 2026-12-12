import { matchPet } from './context';
import type { Engine } from './engine';
import { calculateMenuDisplay, menuInputToStat, menuWorld } from './menu';
import { RARITIES, type EggDef, type EggResult, type Selection } from './types';
import { clamp } from '#lib/utils.js';

export type SummaryView = 'debug' | 'total';
export type SummaryStatId =
	| 'luck'
	| 'secretLuck'
	| 'celestialLuck'
	| 'infinityLuck'
	| 'shinyChance'
	| 'mythicChance'
	| 'shinyMythic'
	| 'xlChance'
	| 'hatchSpeed'
	| 'eggsPerSecond';

export function calculateStatsSummary(
	engine: Engine,
	selection: Selection,
	egg: EggDef,
	result: EggResult,
	view: SummaryView
) {
	const { data } = engine;
	const stats = { ...result.stats };
	if (view === 'debug') {
		const world = menuWorld(engine, selection, { egg: egg.id });
		const worldOnly: EggDef = { id: '', name: '', world, tags: [], pets: [] };
		const menu = calculateMenuDisplay(engine, selection, { egg: egg.id, state: result.state });
		for (const stat of data.stats) {
			const line = data.menuDisplay.lines.find((line) => line.stat === stat.id);
			const reading = menu.find((reading) => reading.stat === stat.id);
			stats[stat.id] =
				selection.manualStats?.[stat.id] ??
				(line && reading
					? menuInputToStat(line, reading.value)
					: engine.evaluateStatForEggDef(stat.id, selection, worldOnly).value);
		}
	} else {
		for (const [stat, cap] of Object.entries(egg.poolStatCaps ?? {})) {
			stats[stat] = Math.min(stats[stat], cap);
		}
	}

	const shiny = clamp(stats.shinyChance, 0, 1);
	const mythic = clamp(stats.mythicChance, 0, 1);
	const xl = data.variants.find((variant) => variant.id === 'xl')!;
	const xlChances = RARITIES.map((rarity) => ({
		rarity,
		chance: clamp(stats.xlChance * (xl.baseByRarity?.[rarity] ?? 0), 0, 1)
	}));
	const values: Record<SummaryStatId, number> = {
		luck: (stats.luck - 1) * 100,
		secretLuck: stats.secretLuck,
		celestialLuck: stats.celestialLuck,
		infinityLuck: stats.infinityLuck,
		shinyChance: shiny,
		mythicChance: mythic,
		shinyMythic: shiny * mythic,
		xlChance: xlChances.find((entry) => entry.rarity === 'secret')!.chance,
		hatchSpeed: stats.hatchSpeed * 100,
		eggsPerSecond:
			(result.stats.hatchSpeed * (selection.eggsPerHatch ?? 1)) / data.mechanics.hatch.baseSeconds
	};

	const rules = egg.infinity
		? data.poolRules.filter((rule) => egg.infinity!.rarityRules.includes(rule.id))
		: data.poolRules;
	const luckApplies = (stat: string) =>
		rules.some((rule) => {
			if (rule.stat !== stat) return false;
			return result.pets.some((pet) => {
				if (!matchPet(rule.pets, pet)) return false;
				if (!pet.injectedBy) return true;
				const injection = data.injections.find((entry) => entry.id === pet.injectedBy)!;
				const injectedPet = injection.pets.find((entry) => entry.id === pet.id)!;
				return ![...(injection.exemptFrom ?? []), ...(injectedPet.exemptFrom ?? [])].includes(
					rule.id
				);
			});
		});
	const shinyApplies = result.pets.some((pet) => pet.variantChances.shiny > 0);
	const mythicApplies = result.pets.some((pet) => pet.variantChances.mythic > 0);
	const applicable: Record<SummaryStatId, boolean> = {
		luck: luckApplies('luck'),
		secretLuck: luckApplies('secretLuck'),
		celestialLuck: luckApplies('celestialLuck'),
		infinityLuck: luckApplies('infinityLuck'),
		shinyChance: shinyApplies,
		mythicChance: mythicApplies,
		shinyMythic: result.pets.some((pet) => pet.combos['shiny-mythic'] > 0),
		xlChance: true,
		hatchSpeed: true,
		eggsPerSecond: true
	};
	return { values, applicable, xlChances };
}
