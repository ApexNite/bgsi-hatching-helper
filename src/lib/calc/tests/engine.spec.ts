import { describe, expect, it } from 'vitest';
import {
	createEngine,
	loadGameData,
	meanSecondsToHatch,
	secondsForConfidence,
	validateGameData,
	type GameData,
	type Selection,
	type SourceDef
} from '../index';
import { batchStates } from '../periodic';
import { superEnchantChances } from '../super-enchants';

const PLAIN_DAY = new Date('2026-10-22T12:00:00Z');
const MASTERED = { 'pets-mastery': { level: 'level-23' } };

const real = createEngine(loadGameData());

function close(actual: number, expected: number, rel = 1e-9) {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.abs(expected) * rel + 1e-18);
}

function stat(
	id: string,
	sources: Selection['sources'],
	context?: { egg?: string; state?: string; pet?: string },
	extra: Selection = {}
) {
	return real.evaluateStat(id, { date: PLAIN_DAY, ...extra, sources }, context).value;
}

function fixture(modify: (d: GameData) => void = () => {}) {
	const d = structuredClone(loadGameData());
	d.pets.push(
		{ id: 't-common', name: 'T Common', rarity: 'common', tags: [] },
		{ id: 't-rare', name: 'T Rare', rarity: 'rare', tags: [] },
		{ id: 't-epic', name: 'T Epic', rarity: 'epic', tags: [] },
		{ id: 't-leg', name: 'T Legendary', rarity: 'legendary', tags: [] },
		{ id: 't-leg-tiny', name: 'T Tiny Legendary', rarity: 'legendary', tags: [] },
		{ id: 't-secret', name: 'T Secret', rarity: 'secret', tags: [] },
		{ id: 't-void', name: 'T Void', rarity: 'secret', tags: ['void'] },
		{ id: 't-cel', name: 'T Celestial', rarity: 'secret', tags: ['celestial'] },
		{ id: 't-inf', name: 'T Infinity', rarity: 'secret', tags: ['infinity'] },
		{ id: 't-nomythic', name: 'T No Mythic', rarity: 'legendary', tags: ['no-mythic'] }
	);
	d.eggs.push(
		{
			id: 't-egg',
			name: 'Test Egg',
			tags: [],
			pets: [
				{ id: 't-common', chance: 0.6 },
				{ id: 't-rare', chance: 0.2 },
				{ id: 't-epic', chance: 0.2 },
				{ id: 't-leg', chance: 1e-3 }
			]
		},
		{
			id: 't-secrets',
			name: 'Test Secrets',
			tags: [],
			pets: [
				{ id: 't-common', chance: 1 },
				{ id: 't-leg', chance: 1e-3 },
				{ id: 't-leg-tiny', chance: 5e-7 },
				{ id: 't-nomythic', chance: 1e-4 },
				{ id: 't-secret', chance: 1e-8 },
				{ id: 't-void', chance: 1e-8 },
				{ id: 't-cel', chance: 1e-8 },
				{ id: 't-inf', chance: 1e-8 }
			]
		}
	);
	modify(d);
	expect(validateGameData(d)).toEqual([]);
	return createEngine(d);
}

const chanceOf = (result: { pets: { id: string; chance: number }[] }, id: string) =>
	result.pets.find((p) => p.id === id)?.chance ?? 0;
const petOf = <T extends { id: string }>(result: { pets: T[] }, id: string) => {
	const pet = result.pets.find((p) => p.id === id);
	if (!pet) throw new Error(`missing ${id}`);
	return pet;
};

describe('bundled data', () => {
	it('passes validation', () => {
		expect(validateGameData(loadGameData())).toEqual([]);
	});

	it('rejects malformed egg availability flags', () => {
		const data = structuredClone(loadGameData());
		Object.assign(data.eggs[0], { disabled: 'true' });
		expect(validateGameData(data)).toContain('egg infinity-egg: disabled must be a boolean');
	});

	it('rejects malformed egg release dates', () => {
		const data = structuredClone(loadGameData());
		data.eggs[0].releaseDate = 'not-a-date';
		expect(validateGameData(data)).toContain('egg infinity-egg: bad release date "not-a-date"');
	});

	it('rejects invalid egg pool stat caps', () => {
		const data = structuredClone(loadGameData());
		Object.assign(data.eggs[0], {
			poolStatCaps: { luck: 0, secretLuck: Infinity, hatchSpeed: 2, unknownStat: 2 }
		});
		const errors = validateGameData(data);
		expect(errors).toContain(
			'egg infinity-egg: poolStatCaps.luck must be a finite multiplier of at least 1'
		);
		expect(errors).toContain(
			'egg infinity-egg: poolStatCaps.secretLuck must be a finite multiplier of at least 1'
		);
		expect(errors).toContain('egg infinity-egg: stat "hatchSpeed" has no pool rule to cap');
		expect(errors).toContain('egg infinity-egg: unknown stat "unknownStat" in poolStatCaps');
	});

	it('caps Santa Egg pool Luck and Secret Luck without capping the displayed stats', () => {
		const result = real.calculateEgg('santa-egg', {
			date: PLAIN_DAY,
			manualStats: { luck: 25_000, secretLuck: 5 }
		});
		const commonChance = chanceOf(result, 'santa-hat-doggy');
		const secretChance = chanceOf(result, 'santa-ghost-spirit');
		close(secretChance / commonChance / (3e-12 / 0.66), 20_000 * 3);
		expect(result.stats.luck).toBe(25_000);
		expect(result.stats.secretLuck).toBe(5);
	});

	it('applies pool stat caps by stat id, including non-Luck stats', () => {
		const engine = fixture((data) => {
			data.eggs.find((egg) => egg.id === 't-secrets')!.poolStatCaps = { voidLuck: 2 };
		});
		const result = engine.calculateEgg('t-secrets', {
			date: PLAIN_DAY,
			manualStats: { voidLuck: 5 }
		});
		close(chanceOf(result, 't-void') / chanceOf(result, 't-common'), 2e-8);
		expect(result.stats.voidLuck).toBe(5);
	});

	it('keeps current Christmas elixir targets without disabled egg records', () => {
		const data = loadGameData();
		expect(data.eggs.every((egg) => !egg.disabled)).toBe(true);
		const eggIds = data.eggs.map((egg) => egg.id);
		for (const id of [
			'skelly-egg',
			'vampire-egg',
			'creaking-egg',
			'luminant-egg',
			'super-halloween-egg',
			'wintery-egg',
			'admin-shadow-egg',
			'admin-diy-egg',
			'thanksgiving-egg'
		]) {
			expect(eggIds).not.toContain(id);
		}
		for (const egg of ['santa-egg', 'hollygala-egg', 'starlight-egg']) {
			expect(stat('luck', { 'star-elixir': true }, { egg })).toBe(2);
			expect(stat('infinityLuck', { 'ultra-infinity-elixir': true }, { egg })).toBe(1.5);
		}
		expect(stat('luck', { 'star-elixir': true }, { egg: 'common-egg' })).toBe(1);
		expect(stat('infinityLuck', { 'ultra-infinity-elixir': true }, { egg: 'common-egg' })).toBe(1);
	});

	it('applies Christmas upgrades at their highest levels to Christmas eggs', () => {
		for (const egg of ['santa-egg', 'hollygala-egg', 'starlight-egg']) {
			close(stat('luck', { 'christmas-luck-upgrade': { level: 'level-8' } }, { egg }), 1.4);
			close(
				stat('secretLuck', { 'christmas-secret-luck-upgrade': { level: 'level-7' } }, { egg }),
				1.35
			);
			close(
				stat('infinityLuck', { 'christmas-infinity-luck-upgrade': { level: 'level-7' } }, { egg }),
				1.3
			);
		}
		expect(
			stat('luck', { 'christmas-luck-upgrade': { level: 'level-8' } }, { egg: 'common-egg' })
		).toBe(1);
	});

	it('does not grant Mythic to source pets without Mythic artwork', () => {
		const engine = fixture((d) =>
			d.injections
				.find((i) => i.id === 'secret-bounty')!
				.pets.push({
					id: 'giant-snow-mole',
					chance: 4e-9
				})
		);
		const result = engine.calculateEgg('common-egg', {
			date: PLAIN_DAY,
			sources: MASTERED,
			injections: { 'secret-bounty': ['giant-snow-mole'] }
		});
		const pet = petOf(result, 'giant-snow-mole');
		expect(pet.baseChance).toBe(4e-9);
		expect(pet.combos.shiny).toBeGreaterThan(0);
		expect(pet.combos.mythic).toBe(0);
	});

	it('uses the updated Secret XL chance without changing common XL odds', () => {
		const result = real.calculateEgg('common-egg', { date: PLAIN_DAY }, { variants: { xl: true } });
		close(petOf(result, 'king-doggy').variantChances.xl, 0.4 / 100);
		close(petOf(result, 'doggy').variantChances.xl, 0.0002 / 100);
	});
});

describe('luck stat', () => {
	it('starts at 1 and only applies the multiplier group above 1x', () => {
		expect(stat('luck', {})).toBe(1);
		expect(stat('luck', { 'green-fragment': { count: 30 } })).toBeCloseTo(1, 12);
		expect(stat('luck', { 'green-fragment': { count: 40 } })).toBeCloseTo(1.2, 12);
		expect(stat('luck', { 'lucky-global-event': true, 'double-luck-gamepass': true })).toBe(4);
	});

	it('applies add -> group -> postAdd -> multiply in game order', () => {
		const luck = stat('luck', {
			'lucky-potion': { level: 'infinity' },
			'lucky-global-event': true,
			'double-luck-gamepass': true,
			'board-game': true,
			'guild-perks': { level: 'max' }
		});
		close(luck, ((1 + 6) * 4 + 2.5) * 1.25);
	});

	it('applies rift luck only to riftable eggs', () => {
		expect(stat('luck', { rift: { level: '25x' } }, { egg: 'rainbow-egg' })).toBe(26);
		expect(stat('luck', { rift: { level: '25x' } }, { egg: 'common-egg' })).toBe(1);
	});

	it('only grants the fragment set bonus when every fragment is maxed', () => {
		const three = {
			'green-fragment': { count: 250 },
			'blue-fragment': { count: 250 },
			'purple-fragment': { count: 250 }
		};
		close(stat('luck', three), 7.5); // group sum 7.5 > 1, no set bonus
		close(stat('luck', { ...three, 'rainbow-fragment': { count: 250 } }), 7.5 * 1.25);
	});

	it('ignores selections with unknown levels and clamps counts', () => {
		expect(stat('luck', { 'lucky-potion': { level: 'vi' } })).toBe(1);
		expect(stat('luck', { 'lucky-potion': true })).toBe(1);
		close(stat('luck', { 'high-roller': { count: 99 } }), 1 + 20 * 0.1);
	});

	it('uses only the current milestone tier', () => {
		close(stat('luck', { 'hatching-milestone': { level: 'omega-iii' } }), 5.5);
	});

	it('adds Lucky Streak automatically from the Pets mastery', () => {
		expect(stat('luck', {})).toBe(1);
		close(stat('luck', { 'pets-mastery': { level: 'level-4' } }), 1.2);
		close(stat('luck', { 'pets-mastery': { level: 'level-10' } }), 1.2);
		close(stat('luck', { 'pets-mastery': { level: 'level-11' } }), 1.3);
	});

	it('only applies Lucky Streak to eggs with a hatchable legendary', () => {
		const mastered = { date: PLAIN_DAY, sources: MASTERED };
		const plain = { date: PLAIN_DAY };
		const common = real.calculateEgg('common-egg', mastered);
		const commonPlain = real.calculateEgg('common-egg', plain);
		expect(common.stats.luck).toBe(1);
		close(petOf(common, 'king-doggy').chance, petOf(commonPlain, 'king-doggy').chance);

		const legendary = real.calculateEgg('spikey-egg', mastered);
		const legendaryPlain = real.calculateEgg('spikey-egg', plain);
		close(legendary.stats.luck, 1.3);
		expect(legendary.pets.find((pet) => pet.rarity === 'legendary')!.chance).toBeGreaterThan(
			legendaryPlain.pets.find((pet) => pet.rarity === 'legendary')!.chance
		);
		for (const [level, expected] of [
			['level-3', 1],
			['level-4', 1.2],
			['level-10', 1.2],
			['level-11', 1.3]
		] as const) {
			const sources = { 'pets-mastery': { level } };
			close(stat('luck', sources, { egg: 'spikey-egg' }), expected);
			expect(stat('luck', sources, { egg: 'common-egg' })).toBe(1);
		}
		expect(real.evaluateStat('luck', mastered, { egg: 'common-egg' }).value).toBe(1);
	});

	it('checks Lucky Streak against the selected state and injected pets', () => {
		const engine = fixture((data) => {
			data.eggs.find((egg) => egg.id === 't-egg')!.states = [
				{
					id: 'no-legendary',
					name: 'No Legendary',
					tags: [],
					matchesEggId: true,
					pets: [{ id: 't-common', chance: 1 }]
				}
			];
			const injection = data.injections.find((entry) => entry.id === 'secret-bounty')!;
			injection.pets.push({ id: 't-leg', chance: 0.001 });
			injection.schedule.push({ date: '2026-10-22', pet: 't-leg', eggs: { ids: ['t-egg'] } });
		});
		const selection = {
			date: PLAIN_DAY,
			sources: MASTERED,
			injections: { 'secret-bounty': [] }
		};
		const state = { state: 'no-legendary' };
		close(engine.calculateEgg('t-egg', selection).stats.luck, 1.3);
		expect(engine.calculateEgg('t-egg', selection, state).stats.luck).toBe(1);
		close(
			engine.calculateEgg(
				't-egg',
				{ ...selection, injections: { 'secret-bounty': ['t-leg'] } },
				state
			).stats.luck,
			1.3
		);
		const scheduled = { ...selection, injections: undefined };
		close(engine.calculateEgg('t-egg', scheduled, state).stats.luck, 1.3);
	});

	it('checks Lucky Streak against the selected Infinity world pool', () => {
		const engine = fixture((data) => {
			for (const egg of data.eggs) {
				if (egg.infinityPool === 'seven-seas') delete egg.infinityPool;
			}
			const egg = data.eggs.find((entry) => entry.id === 't-egg')!;
			egg.infinityPool = 'seven-seas';
			egg.pets = egg.pets.filter((pet) => pet.id !== 't-leg');
		});
		const selection = { date: PLAIN_DAY, sources: MASTERED };
		expect(
			engine.calculateEgg('infinity-egg', { ...selection, infinityWorld: 'seven-seas' }).stats.luck
		).toBe(1);
		close(
			engine.calculateEgg('infinity-egg', { ...selection, infinityWorld: 'the-overworld' }).stats
				.luck,
			1.3
		);
	});

	it('applies daily perks on their weekday, with Premium replacing the free perks', () => {
		const saturday = { date: new Date('2026-10-24T12:00:00Z') };
		const tuesday = { date: new Date('2026-10-27T12:00:00Z') };
		const premium = { 'premium-daily-perks': true } as const;
		expect(stat('luck', {}, undefined, saturday)).toBe(3);
		expect(stat('luck', premium, undefined, saturday)).toBe(4.5);
		expect(stat('luck', premium)).toBe(1);
		close(stat('hatchSpeed', {}, undefined, tuesday), 1.15);
		close(stat('hatchSpeed', premium, undefined, tuesday), 1.3);
		for (const [date, id, free, paid] of [
			['2026-10-26', 'luck', 3, 3.5],
			['2026-10-26', 'xlChance', 1 / 1.2, 1 / 1.4],
			['2026-10-27', 'infinityLuck', 1.1, 1.15],
			['2026-10-28', 'secretLuck', 1.25, 1.35],
			['2026-10-28', 'mythicChance', 0.011, 0.0115],
			['2026-10-23', 'luck', 2.5, 3.25],
			['2026-10-23', 'shinyChance', 0.0275, 0.02875]
		] as const) {
			const day = { date: new Date(`${date}T12:00:00Z`) };
			close(stat(id, {}, undefined, day), free);
			close(stat(id, premium, undefined, day), paid);
		}
	});

	it('interpolates counted sources', () => {
		close(stat('luck', { 'infinite-season': { count: 1250 } }), 4.75);
		close(stat('celestialLuck', { 'infinite-season': { count: 1250 } }), 2);
		close(stat('luck', { 'infinite-season': { count: 3000 } }), 8.5);
		close(stat('luck', { 'bubble-shrine-blessing': { count: 50 } }), 3.5);
		expect(stat('hatchSpeed', { 'bubble-shrine-blessing': { count: 10 } })).toBe(1);
		close(stat('hatchSpeed', { 'bubble-shrine-blessing': { count: 20 } }), 2.05);
		close(stat('hatchSpeed', { 'bubble-shrine-blessing': { count: 50 } }), 2.25);
		const hatchers = { 'christmas-hatchers': { count: 4 } };
		close(stat('luck', hatchers, { egg: 'starlight-egg' }), 1.001);
		close(stat('luck', hatchers, { egg: 'hollygala-egg' }), 1.001);
		expect(stat('luck', hatchers, { egg: 'santa-egg' })).toBe(1);
	});

	it.each([
		['the-overworld-index', 'common-egg'],
		['minigame-paradise-index', 'showman-egg'],
		['seven-seas-index', 'atlantis-egg']
	])('applies %s boosts only to its own world', (id, matchingEgg) => {
		const normal = { [id]: { options: ['normal'] } };
		const shiny = { [id]: { options: ['shiny'] } };
		for (const egg of ['common-egg', 'showman-egg', 'atlantis-egg', 'infinity-egg', 'santa-egg']) {
			const matches = egg === matchingEgg;
			expect(stat('luck', normal, { egg })).toBe(matches ? 1.5 : 1);
			close(stat('shinyChance', normal, { egg }), matches ? 0.0375 : 0.025);
			close(stat('mythicChance', shiny, { egg }), matches ? 0.015 : 0.01);
			expect(stat('luck', shiny, { egg })).toBe(1);
		}
		expect(stat('luck', { [id]: { options: ['bogus'] } }, { egg: matchingEgg })).toBe(1);
	});
});

describe('elixirs', () => {
	it('applies Aurora Elixir IV and Infinity scaling to Christmas eggs', () => {
		const eggs = ['santa-egg', 'starlight-egg', 'hollygala-egg'];
		for (const egg of eggs) {
			const sources = { 'aurora-elixir': true };
			expect(stat('luck', sources, { egg })).toBe(3);
			close(stat('shinyChance', sources, { egg }), 0.0375);
			close(stat('mythicChance', sources, { egg }), 0.015);
		}
		const scaled = { 'aurora-elixir': true, 'aurora-infinity-elixir': true };
		expect(stat('luck', scaled, { egg: 'starlight-egg' })).toBe(4);
		close(stat('shinyChance', scaled, { egg: 'starlight-egg' }), 0.04375);
		close(stat('mythicChance', scaled, { egg: 'starlight-egg' }), 0.0175);
		expect(stat('luck', { 'aurora-elixir': true }, { egg: 'common-egg' })).toBe(1);
		expect(stat('luck', { 'aurora-infinity-elixir': true }, { egg: 'starlight-egg' })).toBe(1);
	});

	it('Super Secret Elixir replaces the Secret Elixir', () => {
		const both = { 'secret-elixir': true, 'super-secret-elixir': true } as const;
		expect(real.activeSources({ sources: both })).not.toContain('secret-elixir');
		expect(stat('secretLuck', both)).toBe(2);
		close(stat('mythicChance', both), 0.01 / 2);
		close(stat('mythicChance', { 'secret-elixir': true }), 0.01 / 5);
	});

	it('Infinity Elixir leaves secret luck unchanged and cancels its mythic bonus with a Secret Elixir', () => {
		const inf = { 'infinity-elixir': true } as const;
		expect(stat('secretLuck', inf)).toBe(1);
		expect(stat('secretLuck', { ...inf, 'secret-elixir': true })).toBe(2);
		expect(stat('secretLuck', { ...inf, 'super-secret-elixir': true })).toBe(2);
		close(stat('mythicChance', inf), 0.02);
		close(stat('shinyChance', inf), 0.05);
		expect(stat('luck', inf)).toBe(2);
		close(stat('mythicChance', { ...inf, 'secret-elixir': true }), 0.01 / 5);
		close(stat('mythicChance', { ...inf, 'super-secret-elixir': true }), 0.01);
	});

	it('uses actual Secret Luck for hatches, including manual debug readings', () => {
		const engine = fixture();
		const sources = { 'infinity-elixir': true, 'secret-elixir': true };
		const calculated = engine.calculateEgg('t-secrets', { date: PLAIN_DAY, sources });
		const manual = engine.calculateEgg('t-secrets', {
			date: PLAIN_DAY,
			sources,
			manualStats: { secretLuck: 4 }
		});
		close(chanceOf(calculated, 't-secret') / chanceOf(calculated, 't-common'), 4e-8);
		close(chanceOf(manual, 't-secret'), chanceOf(calculated, 't-secret'));
	});

	it('Star and Ultra Infinity elixirs only affect their egg lists', () => {
		expect(stat('luck', { 'star-elixir': true }, { egg: 'santa-egg' })).toBe(2);
		expect(stat('luck', { 'star-elixir': true }, { egg: 'hollygala-egg' })).toBe(2);
		expect(stat('luck', { 'star-elixir': true }, { egg: 'starlight-egg' })).toBe(2);
		const ultra = {
			'ultra-infinity-elixir': true,
			'rainbow-fragment': { count: 250 },
			'infinity-global-event': true
		};
		close(stat('infinityLuck', ultra, { egg: 'santa-egg' }), (1.5 + 0.2) * 2);
		close(stat('infinityLuck', ultra, { egg: 'common-egg' }), (1 + 0.2) * 2);
	});
});

describe('milestones and shrines', () => {
	it('applies the newest Guild Perks levels', () => {
		expect(stat('luck', { 'guild-perks': { level: 'level-26' } })).toBe(1.25);
		expect(stat('hatchSpeed', { 'guild-perks': { level: 'level-27' } })).toBe(1.25);
		expect(stat('secretLuck', { 'guild-perks': { level: 'level-28' } })).toBe(1.15);
	});

	it('Secret Pets milestone gives luck and secret luck but no shiny/mythic', () => {
		const m = { 'secret-pets-milestone': { level: 'omega-iii' } };
		close(stat('luck', m), 4.5);
		close(stat('secretLuck', m), 1.1);
		close(stat('shinyChance', m), 0.025);
		close(stat('mythicChance', m), 0.01);
	});

	it('keeps Permanent Shrine slot-specific', () => {
		const sources = { 'permanent-shrine': { level: 'luck' } };
		const slots = { 'permanent-shrine': ['common-egg'] };
		expect(stat('luck', sources, { egg: 'common-egg' }, { slots })).toBe(2.5);
		expect(stat('luck', sources, { egg: 'spotted-egg' }, { slots })).toBe(1);
		expect(stat('luck', sources, { egg: 'common-egg' })).toBe(1);
	});
});

describe('pool rules', () => {
	it('boosts epics up to 4x, takes the gain from common/rare and clamps at zero', () => {
		const engine = fixture();
		const sources = {
			'luck-rune': { level: 'ii' },
			'lucky-global-event': true,
			'double-luck-gamepass': true
		};
		const r = engine.calculateEgg('t-egg', { date: PLAIN_DAY, sources });
		expect(r.stats.luck).toBe(6);
		const epic = 0.2 * 4;
		const each = (epic - 0.2) / 2;
		const raw = { common: 0.6 - each, rare: Math.max(0, 0.2 - each), epic, leg: 1e-3 * 6 };
		const total = raw.common + raw.rare + raw.epic + raw.leg;
		close(chanceOf(r, 't-common'), raw.common / total);
		expect(chanceOf(r, 't-rare')).toBe(0);
		close(chanceOf(r, 't-epic'), raw.epic / total);
		close(chanceOf(r, 't-leg'), raw.leg / total);
	});

	it('leaves the pool unchanged without luck', () => {
		const r = fixture().calculateEgg('t-egg', { date: PLAIN_DAY });
		close(chanceOf(r, 't-epic'), 0.2 / 1.001);
		close(chanceOf(r, 't-leg'), 1e-3 / 1.001);
	});

	it('applies secret, void, celestial and infinity luck only to their pets', () => {
		const engine = fixture();
		const sources = {
			'secret-global-event': true,
			'super-void': { count: 10 },
			'infinite-season': { count: 2500 },
			'infinity-global-event': true
		};
		const r = engine.calculateEgg('t-secrets', { date: PLAIN_DAY, sources });
		const luck = 1 + 7.5;
		expect(r.stats.luck).toBe(luck);
		const base = r.pets.find((p) => p.id === 't-common')!.chance;
		const ratio = (id: string) => chanceOf(r, id) / base / 1e-8 / luck;
		close(ratio('t-secret'), 2);
		close(ratio('t-void'), 2 * 2);
		close(ratio('t-cel'), 2 * 3);
		close(ratio('t-inf'), 2 * 2);
		close(chanceOf(r, 't-leg') / base, 1e-3 * luck);
	});

	it('supports effects that target specific pets within specific eggs', () => {
		const voidPotion: SourceDef = {
			id: 'void-secret-potion',
			name: 'Void Secret Potion',
			category: 'potions',
			effects: [
				{
					stat: 'secretLuck',
					stage: 'multiply',
					eggs: { ids: ['t-secrets'] },
					pets: { tags: ['void'] },
					value: 3
				}
			]
		};
		const engine = fixture((d) => d.sources.push(voidPotion));
		const sel = { date: PLAIN_DAY, sources: { 'void-secret-potion': true as const } };
		const r = engine.calculateEgg('t-secrets', sel);
		const base = chanceOf(r, 't-common');
		close(chanceOf(r, 't-void') / base, 3e-8);
		close(chanceOf(r, 't-secret') / base, 1e-8);
		expect(r.stats.secretLuck).toBe(1);
		expect(engine.evaluateStat('secretLuck', sel, { egg: 't-secrets', pet: 't-void' }).value).toBe(
			3
		);
		expect(engine.evaluateStat('secretLuck', sel, { egg: 't-egg', pet: 't-void' }).value).toBe(1);
	});
});

describe('variants', () => {
	it('unlocks shiny at Pets mastery 2, mythic at 6, and golden eggs at 4', () => {
		const engine = fixture();
		const v = (level?: string) =>
			petOf(
				engine.calculateEgg('t-secrets', {
					date: PLAIN_DAY,
					sources: level ? { 'pets-mastery': { level } } : {}
				}),
				't-leg'
			).variantChances;
		expect(v()).toMatchObject({ shiny: 0, mythic: 0 });
		expect(v('level-2')).toMatchObject({ shiny: 0.025, mythic: 0 });
		close(v('level-4').shiny, 0.025 + 0.975 / 75);
		close(v('level-6').mythic, 0.01);
	});

	it('limits mythic to legendary/secret pets without the no-mythic tag', () => {
		const r = fixture().calculateEgg('t-secrets', { date: PLAIN_DAY, sources: MASTERED });
		expect(petOf(r, 't-common').variantChances.mythic).toBe(0);
		expect(petOf(r, 't-nomythic').variantChances.mythic).toBe(0);
		close(petOf(r, 't-secret').variantChances.mythic, 0.01);
	});

	it('produces combo chances as the product of independent variant rolls', () => {
		const r = fixture().calculateEgg('t-secrets', { date: PLAIN_DAY, sources: MASTERED });
		const pet = petOf(r, 't-secret');
		expect(Object.keys(pet.combos)).toHaveLength(15);
		const s = pet.variantChances.shiny;
		const m = pet.variantChances.mythic;
		close(pet.combos['shiny-mythic'], pet.chance * s * m);
		expect(pet.combos['shiny-mythic-xl']).toBe(0);
	});

	it('computes XL only when toggled on, for any egg, and reports where it is available', () => {
		const calc = (egg: string, view = {}, extra: Selection = {}) =>
			real.calculateEgg(egg, { date: PLAIN_DAY, sources: MASTERED, ...extra }, view);
		const xl = (r: ReturnType<typeof calc>) => petOf(r, 'red-golem').variantChances.xl;
		const base = 2e-6; // red-golem is common

		const off = calc('rainbow-egg');
		expect(xl(off)).toBe(0);
		expect(off.variants.xl).toEqual({ enabled: false, availableBy: ['daily-rotation'] });
		close(xl(calc('rainbow-egg', { variants: { xl: true } })), base);

		expect(calc('spotted-egg').variants.xl.availableBy).toEqual([]);
		const event = calc(
			'spotted-egg',
			{ variants: { xl: true } },
			{ sources: { ...MASTERED, 'xl-global-event': true } }
		);
		expect(event.variants.xl.availableBy).toEqual(['global-event']);
		expect(off.variants.shiny).toEqual({ enabled: true, availableBy: [] });
	});

	it('stacks XL boosts and the (game-literal) XL divisor', () => {
		const sources = {
			'xl-global-event': true,
			'super-xl-plus': { count: 20 },
			'super-xl-elixir': true,
			'world-eggs-milestone': { level: 'omega-iii' }
		} as const;
		close(stat('xlChance', sources), (1 / 1.015) * (1 + 20 * 0.25) * 1.5);
	});

	it('limits Super to rare legendaries and doubles it with Palooza and the elixir', () => {
		const engine = fixture();
		const run = (sources: Selection['sources']) =>
			engine.calculateEgg('t-secrets', { date: PLAIN_DAY, sources });
		expect(petOf(run({}), 't-leg').variantChances.super).toBe(0);
		expect(petOf(run({}), 't-secret').variantChances.super).toBe(0);
		close(petOf(run({}), 't-leg-tiny').variantChances.super, 0.0005);
		close(
			petOf(run({ 'super-palooza': true, 'super-legendary-elixir': true }), 't-leg-tiny')
				.variantChances.super,
			0.002
		);
	});
});

describe('periodic mechanics', () => {
	const burst = (ids: string[]) =>
		loadGameData().mechanics.periodic.filter((p) => ids.includes(p.id));

	it('enumerates burst states exactly', () => {
		const single = batchStates(burst(['burst-blessing']), 1);
		expect(single.map((st) => st.multipliers)).toEqual([{}, { luck: 10 }]);
		close(single[0].weight, 0.99);
		close(single[1].weight, 0.01);
		const both = batchStates(burst(['burst-blessing', 'burst-blessing-plus']), 1);
		const weight = (m: number) => both.find((s) => s.multipliers.luck === m)?.weight ?? 0;
		close(weight(10), 2 / 300);
		close(weight(15), 3 / 300);
		close(weight(25), 1 / 300);
	});

	it('boosts only one egg of a multi-egg hatch (Burst Blessing)', () => {
		for (const eggsPerHatch of [1, 3, 7, 10, 12]) {
			const states = batchStates(burst(['burst-blessing']), eggsPerHatch);
			close(states.find((s) => s.multipliers.luck)!.weight, 0.01);
			close(
				states.reduce((a, st) => a + st.weight, 0),
				1
			);
		}
		const all = burst(['burst-blessing']).map((p) => ({ ...p, affects: 'allEggs' as const }));
		close(batchStates(all, 3).find((s) => s.multipliers.luck)!.weight, 0.03);
		const r = real.calculateEgg('common-egg', {
			date: PLAIN_DAY,
			eggsPerHatch: 3,
			sources: { 'super-burst': true }
		});
		close(r.states.find((s) => s.multipliers.luck)!.weight, 0.01);
	});

	it('blends burst luck into pet chances', () => {
		const engine = fixture();
		const plain = engine.calculateEgg('t-secrets', { date: PLAIN_DAY, sources: MASTERED });
		const r = engine.calculateEgg('t-secrets', {
			date: PLAIN_DAY,
			sources: { ...MASTERED, 'super-burst': true }
		});
		expect(r.states).toHaveLength(2);
		const burstTotal = plain.pets.reduce(
			(a, p) => a + p.chance * (p.rarity === 'legendary' || p.rarity === 'secret' ? 10 : 1),
			0
		);
		const leg = chanceOf(plain, 't-leg');
		close(chanceOf(r, 't-leg'), 0.99 * leg + (0.01 * leg * 10) / burstTotal);
		close(petOf(r, 't-leg').variantChances.shiny, petOf(plain, 't-leg').variantChances.shiny);
	});
});

describe('injections', () => {
	it('adds the scheduled Secret Bounty pet to its egg only, exempt from secret luck', () => {
		const date = new Date('2026-11-28T12:00:00Z');
		const vampire = real.calculateEgg('atlantis-egg', { date });
		const pet = petOf(vampire, 'nightfall');
		expect(pet.injectedBy).toBe('secret-bounty');
		expect(pet.baseChance).toBe(2e-11);
		expect(real.calculateEgg('common-egg', { date }).pets.some((p) => p.id === 'nightfall')).toBe(
			false
		);

		const boosted = real.calculateEgg('atlantis-egg', { date, sources: { 'secret-elixir': true } });
		const ref = (r: typeof vampire) => r.pets[0].chance;
		close(petOf(boosted, 'nightfall').chance / ref(boosted), pet.chance / ref(vampire));
	});

	it('only schedules the current bounty pets; retired ones stay in the catalog', () => {
		const d = loadGameData();
		const bounty = d.injections.find((i) => i.id === 'secret-bounty')!;
		expect(bounty.pets.map((p) => p.id).sort()).toEqual([
			'arctic-tundra',
			'nightfall',
			'snowflake-specter'
		]);
		for (const id of ['pumpkin-spice', 'hellspawn', 'guiding-light'])
			expect(d.pets.some((p) => p.id === id)).toBe(true);
		const dates = bounty.schedule.map((e) => e.date);
		expect(new Set(dates).size).toBe(dates.length);
	});

	it('adds perk-day pets to every regular egg on their weekday', () => {
		const tuesday = new Date('2026-10-20T12:00:00Z');
		const friday = new Date('2026-10-23T12:00:00Z');
		expect(
			real
				.calculateEgg('common-egg', { date: tuesday })
				.pets.some((p) => p.id === 'black-sparkletime')
		).toBe(true);
		expect(
			real.calculateEgg('icy-egg', { date: friday }).pets.some((p) => p.id === 'queen-spitty')
		).toBe(true);
		expect(
			real.calculateEgg('common-egg', { date: PLAIN_DAY }).pets.some((p) => p.injectedBy)
		).toBe(false);
		const inf = real.calculateEgg('infinity-egg', {
			date: tuesday,
			infinityWorld: 'the-overworld'
		});
		expect(inf.pets.some((p) => p.injectedBy)).toBe(false);
	});
});

describe('Infinity Egg', () => {
	it('drops rarities missing from the world and sums to 1', () => {
		const r = real.calculateEgg('infinity-egg', { date: PLAIN_DAY, infinityWorld: 'seven-seas' });
		expect(r.pets.some((p) => p.rarity === 'unique')).toBe(false);
		close(
			r.pets.reduce((a, p) => a + p.chance, 0),
			1
		);
		const pool = new Set(
			loadGameData()
				.eggs.filter((e) => e.infinityPool === 'seven-seas')
				.flatMap((e) => e.pets.map((p) => p.id))
		);
		expect(r.pets.every((p) => pool.has(p.id))).toBe(true);
	});

	it('applies luck to the legendary/secret rarity rows only, without world or egg-specific luck', () => {
		const rarityTotal = (r: { pets: { rarity: string; chance: number }[] }, rarity: string) =>
			r.pets.filter((p) => p.rarity === rarity).reduce((a, p) => a + p.chance, 0);
		const plain = real.calculateEgg('infinity-egg', {
			date: PLAIN_DAY,
			infinityWorld: 'the-overworld'
		});
		const lucky = real.calculateEgg('infinity-egg', {
			date: PLAIN_DAY,
			infinityWorld: 'the-overworld',
			sources: { 'lucky-global-event': true, 'the-overworld-index': { options: ['normal'] } }
		});
		expect(lucky.stats.luck).toBe(2);
		const [l, s] = [0.005, 2.5e-8];
		const total = 0.6 + 0.2 + 0.13 + 0.065 + 2 * (l + s);
		close(rarityTotal(plain, 'legendary'), l / (0.6 + 0.2 + 0.13 + 0.065 + l + s));
		close(rarityTotal(lucky, 'legendary'), (2 * l) / total);
		close(rarityTotal(lucky, 'epic'), 0.065 / total);
	});

	it('requires a world', () => {
		expect(() => real.calculateEgg('infinity-egg', { date: PLAIN_DAY })).toThrow(/infinityWorld/);
	});
});

describe('egg states', () => {
	const stateEgg = (matchesEggId = false) =>
		fixture((d) => {
			d.eggs.find((e) => e.id === 't-egg')!.states = [
				{
					id: 'boosted',
					name: 'Boosted',
					tags: ['permanent-shrine'],
					matchesEggId,
					pets: [
						{ id: 't-common', chance: 0.3 },
						{ id: 't-rare', chance: 0.7 }
					]
				}
			];
		});

	it('uses the state pool and state-specific slot id', () => {
		const engine = stateEgg();
		const date = { date: PLAIN_DAY };
		const result = engine.calculateEgg('t-egg', date, { state: 'boosted' });
		expect(result.state).toBe('boosted');
		expect(petOf(result, 't-common').baseChance).toBe(0.3);
		const sources = { 'permanent-shrine': { level: 'luck' } };
		const selected = engine.calculateEgg(
			't-egg',
			{
				...date,
				sources,
				slots: { 'permanent-shrine': ['t-egg:boosted'] }
			},
			{ state: 'boosted' }
		);
		expect(selected.stats.luck).toBeGreaterThan(result.stats.luck);
	});

	it('does not match id-based schedules unless the state says so', () => {
		const date = new Date('2026-11-05T12:00:00Z');
		const scheduled = (d: GameData, matchesEggId: boolean) => {
			d.eggs.find((e) => e.id === 't-egg')!.states = [
				{
					id: 'boosted',
					name: 'Boosted',
					tags: [],
					matchesEggId,
					pets: [
						{ id: 't-common', chance: 0.3 },
						{ id: 't-rare', chance: 0.7 }
					]
				}
			];
			d.injections
				.find((i) => i.id === 'secret-bounty')!
				.schedule.push({
					date: '2026-11-05',
					pet: 'nightfall',
					eggs: { ids: ['t-egg'] }
				});
		};
		const engine = fixture((d) => scheduled(d, false));
		const has = (view = {}) =>
			engine.calculateEgg('t-egg', { date }, view).pets.some((p) => p.id === 'nightfall');
		expect(has()).toBe(true);
		expect(has({ state: 'boosted' })).toBe(false);
		const shared = fixture((d) => scheduled(d, true));
		expect(
			shared
				.calculateEgg('t-egg', { date }, { state: 'boosted' })
				.pets.some((p) => p.id === 'nightfall')
		).toBe(true);
	});

	it('rejects unknown states', () => {
		expect(() => real.calculateEgg('common-egg', {}, { state: 'nope' })).toThrow(/no state/);
	});
});

describe('True Luck', () => {
	const engine = fixture((d) =>
		d.trueLuck.push(
			{
				id: 't-add-a',
				name: 'A',
				pets: { rarities: ['secret'] },
				stacking: 'add',
				appliesToInjected: false
			},
			{
				id: 't-add-b',
				name: 'B',
				pets: { rarities: ['secret'] },
				stacking: 'add',
				appliesToInjected: true
			}
		)
	);
	const calc = (trueLuck: Record<string, number>) =>
		engine.calculateEgg('t-secrets', { date: PLAIN_DAY }, { trueLuck });

	it('supports any amount and leaves untargeted pets alone', () => {
		for (const amount of [1, 2.5, 4, 10]) {
			const r = calc({ 'true-luck': amount });
			const rel = (id: string) => chanceOf(r, id) / chanceOf(r, 't-common');
			close(rel('t-leg'), 1e-3 * amount);
			close(rel('t-secret'), 1e-8 * amount);
			close(rel('t-void'), 1e-8);
			expect(petOf(r, 't-leg').baseChance).toBe(1e-3);
			expect(petOf(r, 't-leg').trueLuck).toBe(amount);
		}
	});

	it('multiplies "multiply" types and sums "add" types', () => {
		const r = calc({ 'true-luck': 4, 't-add-a': 2, 't-add-b': 3 });
		expect(petOf(r, 't-secret').trueLuck).toBe(4 * (1 + 1 + 2));
		expect(petOf(r, 't-leg').trueLuck).toBe(4);
		expect(petOf(r, 't-void').trueLuck).toBe(1 + 1 + 2);
	});

	it('does not change base-chance selectors such as Super eligibility', () => {
		const sources = { 'pets-mastery': { level: 'level-23' } };
		const r = engine.calculateEgg(
			't-secrets',
			{ date: PLAIN_DAY, sources },
			{ trueLuck: { 'true-luck': 4 } }
		);
		close(petOf(r, 't-leg-tiny').variantChances.super, 0.0005);
	});

	it('respects appliesToInjected', () => {
		const date = new Date('2026-11-28T12:00:00Z');
		const r = real.calculateEgg('atlantis-egg', { date }, { trueLuck: { 'true-luck': 4 } });
		expect(petOf(r, 'nightfall').trueLuck).toBe(1);
	});

	it('is rejected on Infinity Eggs', () => {
		expect(() =>
			real.calculateEgg(
				'infinity-egg',
				{ infinityWorld: 'the-overworld' },
				{ trueLuck: { 'true-luck': 4 } }
			)
		).toThrow(/True Luck/);
	});
});

describe('special mechanics', () => {
	it('applies the Celestial Event to celestial luck', () => {
		expect(stat('celestialLuck', {})).toBe(1);
		expect(stat('celestialLuck', { 'celestial-special-event': true })).toBe(1.25);
	});

	it('gives IgnoredMythics pets a fixed mythic chance without Dark Arts', () => {
		const run = (sources: Selection['sources']) =>
			petOf(real.calculateEgg('common-egg', { date: PLAIN_DAY, sources }), 'king-doggy');
		const plain = run({});
		close(plain.variantChances.mythic, 0.01);
		expect(plain.variantOverrides).toEqual({ mythic: 'ignored-mythics' });
		close(run({ ...MASTERED, 'mythic-potion': { level: 'level-5' } }).variantChances.mythic, 0.01);
		expect(
			petOf(real.calculateEgg('common-egg', { date: PLAIN_DAY }), 'doggy').variantChances.mythic
		).toBe(0);
	});
});

describe('super enchants', () => {
	const list = loadGameData().superEnchants;
	const total = list.reduce((a, e) => a + e.weight, 0);

	it('rolls one enchant by weight on non-shiny pets', () => {
		close(total, 153.6);
		const chances = superEnchantChances(list, { shiny: false });
		close(chances['super-burst'].firstSlot, 45 / 153.6);
		close(
			Object.values(chances).reduce((a, c) => a + c.anySlot, 0),
			1
		);
	});

	it('rolls a second enchant from another family on shiny pets', () => {
		const chances = superEnchantChances(list, { shiny: true });
		close(
			Object.values(chances).reduce((a, c) => a + c.anySlot, 0),
			2
		);
		const family = (f: string) =>
			list.filter((e) => e.family === f).reduce((a, e) => a + e.weight, 0);
		const second = list
			.filter((e) => e.family !== 'burst')
			.reduce((a, e) => a + (e.weight / total) * (45 / (total - family(e.family))), 0);
		close(chances['super-burst'].anySlot, 45 / total + second);
	});
});

describe('hatch speed', () => {
	it('converts hatch speed into eggs per second and expected times', () => {
		expect(real.eggsPerSecond({})).toBeCloseTo(1 / 4.5, 12);
		const sources = {
			'speed-potion': { level: 'infinity' },
			'infinity-elixir': true,
			'fast-hatch-gamepass': true
		};
		close(real.eggsPerSecond({ sources, eggsPerHatch: 3 }), (((1 + 1.25) * 2 + 0.5) * 3) / 4.5);
		expect(meanSecondsToHatch(0.01, 2)).toBe(50);
		close(secondsForConfidence(0.5, 1, 0.75), 2);
		expect(meanSecondsToHatch(0, 1)).toBe(Infinity);
	});
});

describe('validation', () => {
	const broken = (modify: (d: GameData) => void) => {
		const d = structuredClone(loadGameData());
		modify(d);
		return validateGameData(d).join('\n');
	};

	it('rejects implicit or ambiguous targets', () => {
		expect(broken((d) => (d.sources[0].effects[0].eggs = {}))).toMatch(/empty egg selector/);
		expect(
			broken((d) => delete (d.sources[0].effects[0] as Partial<SourceDef['effects'][0]>).eggs)
		).toMatch(/egg target/);
		expect(broken((d) => (d.sources[0].effects[0].pets = {}))).toMatch(/empty pet selector/);
	});

	it('rejects dangling references and mismatched value forms', () => {
		expect(broken((d) => (d.sources[0].effects[0].stage = 'nope'))).toMatch(/has no stage "nope"/);
		expect(broken((d) => (d.sources[0].effects[0].eggs = { tags: ['nope'] }))).toMatch(
			/unknown egg tag/
		);
		expect(broken((d) => d.pets[0].tags.push('nope'))).toMatch(/unknown pet tag/);
		expect(
			broken((d) =>
				d.sources
					.find((s) => s.id === 'board-game')!
					.effects.push({ stat: 'luck', stage: 'add', eggs: 'all', value: { byLevel: { a: 1 } } })
			)
		).toMatch(/byLevel requires/);
		expect(broken((d) => (d.injections[0].schedule[0].pet = 'doggy'))).toMatch(/not listed/);
		expect(broken((d) => d.eggs[1].pets.push({ id: 'ghost', chance: 1 }))).toMatch(
			/unknown pet "ghost"/
		);
		expect(broken((d) => delete d.mechanics.periodic[0].affects)).toMatch(/affects/);
		expect(broken((d) => (d.trueLuck[0].stacking = 'nope' as 'add'))).toMatch(/stacking/);
		expect(broken((d) => (d.superEnchants[0].id = 'nope'))).toMatch(/no source with the same id/);
	});
});
