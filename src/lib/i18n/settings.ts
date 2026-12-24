import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import type { PetAggregateId } from '#lib/results/pet-aggregates.js';

const milestoneTiers: Record<string, () => string> = {
	bronze: m.milestone_bronze,
	silver: m.milestone_silver,
	gold: m.milestone_gold,
	platinum: m.milestone_platinum,
	super: m.milestone_super,
	ultimate: m.milestone_ultimate,
	infinity: m.milestone_infinity,
	omega: m.milestone_omega
};

const shrineStats: Record<string, () => string> = {
	luck: m.stat_luck,
	shiny: m.variant_shiny,
	mythic: m.variant_mythic,
	secret: m.rarity_secret,
	infinity: m.rarity_infinity
};

const sourceLabels: Record<string, () => string> = {
	'christmas-hatchers': m.settings_players_hatching,
	'fragment-set-bonus': m.settings_fragment_set_complete,
	'pets-mastery': m.settings_pets_mastery,
	'guild-perks': m.settings_guild_perks,
	'hatching-milestone': m.settings_hatching_milestone,
	'secret-pets-milestone': m.settings_secret_pets_milestone,
	'world-eggs-milestone': m.settings_world_eggs_milestone,
	rift: m.settings_rift
};

const petAggregateLabels: Record<PetAggregateId, () => string> = {
	legendary: m.pet_aggregate_legendary,
	secret: m.pet_aggregate_secret,
	celestial: m.pet_aggregate_celestial,
	infinity: m.pet_aggregate_infinity,
	void: m.pet_aggregate_void
};

export function petAggregateLabel(id: PetAggregateId): () => string {
	return petAggregateLabels[id];
}

export function settingSourceLabel(category: string, id: string, name: string): string {
	if (category === 'index') return m.category_index();
	return sourceLabels[id]?.() ?? name;
}

export function settingOptionLabel(category: string, id: string, name: string): string {
	if (id === 'custom-rift') return m.common_other();
	if (category === 'index') {
		if (id === 'normal') return m.pet_variant_normal();
		if (id === 'shiny') return m.variant_shiny();
	}

	if (category === 'masteries' || category === 'upgrades') {
		const level = /^level-(\d+)$/.exec(id);
		if (level) {
			const number = new Intl.NumberFormat(getLocale()).format(Number(level[1]));
			return name.endsWith(' (Max)') ? m.common_level_max({ number }) : m.common_level({ number });
		}
	}

	if (category === 'milestones') {
		const level = /^([a-z]+)-(i|ii|iii)$/.exec(id);
		const tier = level && milestoneTiers[level[1]];
		if (level && tier) return m.milestone_tier({ tier: tier(), roman: level[2].toUpperCase() });
	}

	if (category === 'rifts') {
		const multiplier = /^(\d+(?:\.\d+)?)x$/.exec(id);
		if (multiplier)
			return m.format_multiplier({
				value: new Intl.NumberFormat(getLocale()).format(Number(multiplier[1]))
			});
	}

	if (category === 'shrine-buffs') {
		const multiplier = /^\+(\d+(?:\.\d+)?)x /.exec(name);
		const stat = shrineStats[id];
		if (multiplier && stat)
			return m.format_shrine_bonus({
				multiplier: m.format_multiplier({
					value: new Intl.NumberFormat(getLocale()).format(Number(multiplier[1]))
				}),
				stat: stat()
			});
	}

	return name;
}
