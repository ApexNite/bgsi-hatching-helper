import { describe, expect, it, vi } from 'vitest';
import { settingOptionLabel, settingSourceLabel } from '../settings.js';

vi.mock('#lib/paraglide/messages.js', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/paraglide/messages.js')>();
	return {
		...original,
		m: {
			...original.m,
			common_level: ({ number }: { number: string }) => `Niveau ${number}`,
			common_level_max: ({ number }: { number: string }) => `Niveau ${number} (maximum)`,
			milestone_gold: () => 'Or',
			milestone_tier: ({ tier, roman }: { tier: string; roman: string }) => `${roman} ${tier}`,
			stat_luck: () => 'Chance',
			pet_variant_normal: () => 'Ordinaire',
			settings_pets_mastery: () => 'Maîtrise des familiers'
		}
	};
});

describe('setting option labels', () => {
	it('localizes generic levels, tiers, and shrine bonuses', () => {
		expect(settingOptionLabel('masteries', 'level-23', 'Level 23 (Max)')).toBe(
			'Niveau 23 (maximum)'
		);
		expect(settingOptionLabel('upgrades', 'level-2', 'Level 2')).toBe('Niveau 2');
		expect(settingOptionLabel('milestones', 'gold-ii', 'Gold II')).toBe('II Or');
		expect(settingOptionLabel('shrine-buffs', 'luck', '+2.5x Luck')).toBe('+2.5x Chance');
		expect(settingOptionLabel('index', 'normal', 'Normal')).toBe('Ordinaire');
	});

	it('preserves game names and unrecognized options', () => {
		expect(settingOptionLabel('potions', 'lucky-i', 'Lucky I')).toBe('Lucky I');
		expect(settingOptionLabel('milestones', 'new-i', 'New I')).toBe('New I');
	});

	it('localizes generic settings without translating game-specific names', () => {
		expect(settingSourceLabel('masteries', 'pets-mastery', 'Pets Mastery')).toBe(
			'Maîtrise des familiers'
		);
		expect(settingSourceLabel('potions', 'lucky-potion', 'Lucky Potion')).toBe('Lucky Potion');
	});
});
