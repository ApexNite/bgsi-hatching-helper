import { describe, expect, it } from 'vitest';
import {
	chanceWithinSeconds,
	createEngine,
	loadGameData,
	meanSecondsToHatch,
	secondsForConfidence,
	superEnchantChances,
	validateGameData,
	type GameData,
	type SourceDef
} from '../index';

const DATE = new Date('2026-10-22T12:00:00Z');
const data = loadGameData();
const engine = createEngine(data);

function fixture(modify: (data: GameData) => void = () => {}) {
	const d = structuredClone(data);
	d.sources = d.sources.map((source) => ({ ...source, effects: [] }));
	d.injections = [];
	d.poolRules = [];
	d.trueLuck = [];
	d.mechanics.periodic = [];
	for (const egg of d.eggs) {
		delete egg.poolStatCaps;
		if (egg.infinity) egg.infinity.rarityRules = [];
	}
	d.pets.push(
		{ id: 't-common', name: 'Common', rarity: 'common', tags: [] },
		{ id: 't-rare', name: 'Rare', rarity: 'rare', tags: [] },
		{ id: 't-epic', name: 'Epic', rarity: 'epic', tags: [] },
		{ id: 't-legendary', name: 'Legendary', rarity: 'legendary', tags: [] },
		{ id: 't-secret', name: 'Secret', rarity: 'secret', tags: [] },
		{ id: 't-void', name: 'Void', rarity: 'secret', tags: ['void'] }
	);
	d.eggs.push({
		id: 't-egg',
		name: 'Test Egg',
		tags: [],
		pets: [
			{ id: 't-common', chance: 0.6 },
			{ id: 't-rare', chance: 0.2 },
			{ id: 't-epic', chance: 0.2 },
			{ id: 't-legendary', chance: 0.001 }
		]
	});
	d.eggs.push({
		id: 't-secrets',
		name: 'Test Secrets',
		tags: [],
		pets: [
			{ id: 't-common', chance: 1 },
			{ id: 't-legendary', chance: 0.001 },
			{ id: 't-secret', chance: 1e-8 },
			{ id: 't-void', chance: 1e-8 }
		]
	});
	modify(d);
	expect(validateGameData(d)).toEqual([]);
	return createEngine(d);
}

const chanceOf = (result: { pets: { id: string; chance: number }[] }, id: string) =>
	result.pets.find((pet) => pet.id === id)?.chance ?? 0;
const petOf = <T extends { id: string }>(result: { pets: T[] }, id: string) => {
	const pet = result.pets.find((entry) => entry.id === id);
	if (!pet) throw new Error(`Missing fixture pet: ${id}`);
	return pet;
};

describe('game data validation', () => {
	it('accepts bundled game data', () => {
		expect(validateGameData(data)).toEqual([]);
	});

	it('rejects malformed selectors and dangling references', () => {
		const malformedSelector = structuredClone(data);
		const effect = malformedSelector.sources.find((source) => source.effects.length)!.effects[0];
		effect.eggs = {};
		expect(validateGameData(malformedSelector).join('\n')).toMatch(/empty egg selector/);

		const danglingPet = structuredClone(data);
		danglingPet.eggs[0].pets.push({ id: 'missing-pet', chance: 1 });
		expect(validateGameData(danglingPet).join('\n')).toMatch(/unknown pet/);
	});

	it('rejects nonfinite stats, bad pool weights, and an unusable hatch duration before calculation', () => {
		const bad = structuredClone(data);
		bad.stats[0].initial = NaN;
		bad.mechanics.hatch.baseSeconds = 0;
		const entry = bad.eggs.find((egg) => egg.pets.length)!.pets[0];
		entry.chance = Infinity;
		const errors = validateGameData(bad).join('\n');
		expect(errors).toContain(`stat ${bad.stats[0].id}: initial must be finite`);
		expect(errors).toContain('baseSeconds');
		expect(errors).toContain(`pet "${entry.id}" chance`);
	});
});

describe('egg probabilities', () => {
	it('redistributes capped pool gains and clamps depleted recipients at zero', () => {
		const testEngine = fixture((d) => {
			d.stats.push({
				id: 'test-pool-luck',
				name: 'Test Pool Luck',
				initial: 1,
				stages: [{ id: 'add', op: 'add' }]
			});
			d.poolRules = [
				{
					id: 'test-epic-luck',
					name: 'Test Epic Luck',
					stat: 'test-pool-luck',
					pets: { rarities: ['epic'] },
					cap: 4,
					applyIfGreaterThan: 1,
					redistributeTo: { rarities: ['common', 'rare'] }
				}
			];
		});
		const result = testEngine.calculateEgg('t-egg', {
			date: DATE,
			manualStats: { 'test-pool-luck': 4 }
		});
		const total = 0.3 + 0.8 + 0.001;
		expect(chanceOf(result, 't-common')).toBeCloseTo(0.3 / total);
		expect(chanceOf(result, 't-rare')).toBe(0);
		expect(chanceOf(result, 't-epic')).toBeCloseTo(0.8 / total);
	});

	it('caps pool stats without changing the displayed stat value', () => {
		const testEngine = fixture((d) => {
			d.stats.push({
				id: 'test-pool-stat',
				name: 'Test Pool Stat',
				initial: 1,
				stages: [{ id: 'add', op: 'add' }]
			});
			d.poolRules.push({
				id: 'test-pool-rule',
				name: 'Test Pool Rule',
				stat: 'test-pool-stat',
				pets: { tags: ['void'] }
			});
			d.eggs.find((egg) => egg.id === 't-secrets')!.poolStatCaps = {
				'test-pool-stat': 2
			};
		});
		const result = testEngine.calculateEgg('t-secrets', {
			date: DATE,
			manualStats: { 'test-pool-stat': 5 }
		});
		expect(chanceOf(result, 't-void') / chanceOf(result, 't-common')).toBeCloseTo(2e-8);
		expect(result.stats['test-pool-stat']).toBe(5);
	});

	it('targets effects to matching pets and eggs only', () => {
		const targetedEffect: SourceDef = {
			id: 'test-void-potion',
			name: 'Test Void Potion',
			category: 'potions',
			effects: [
				{
					stat: 'test-target-stat',
					stage: 'multiply',
					eggs: { ids: ['t-secrets'] },
					pets: { tags: ['void'] },
					value: 3
				}
			]
		};
		const testEngine = fixture((d) => {
			d.stats.push({
				id: 'test-target-stat',
				name: 'Test Target Stat',
				initial: 1,
				stages: [{ id: 'multiply', op: 'multiply' }]
			});
			d.poolRules.push({
				id: 'test-target-rule',
				name: 'Test Target Rule',
				stat: 'test-target-stat',
				pets: { tags: ['void'] }
			});
			d.sources.push(targetedEffect);
		});
		const selection = { date: DATE, sources: { 'test-void-potion': true as const } };
		const result = testEngine.calculateEgg('t-secrets', selection);
		expect(chanceOf(result, 't-void') / chanceOf(result, 't-common')).toBeCloseTo(3e-8);
		expect(chanceOf(result, 't-secret') / chanceOf(result, 't-common')).toBeCloseTo(1e-8);
		expect(
			testEngine.evaluateStat('test-target-stat', selection, { egg: 't-egg', pet: 't-void' }).value
		).toBe(1);
	});

	it('applies multiplicative and additive True Luck to matching pets', () => {
		const testEngine = fixture((d) =>
			d.trueLuck.push(
				{
					id: 'test-multiply',
					name: 'Test Multiply',
					pets: { rarities: ['secret'] },
					stacking: 'multiply',
					appliesToInjected: false
				},
				{
					id: 'test-add',
					name: 'Test Add',
					pets: { rarities: ['secret'] },
					stacking: 'add',
					appliesToInjected: false
				}
			)
		);
		const result = testEngine.calculateEgg(
			't-secrets',
			{ date: DATE },
			{ trueLuck: { 'test-multiply': 2, 'test-add': 3 } }
		);
		expect(petOf(result, 't-secret').trueLuck).toBe(2 * (1 + 2));
		expect(petOf(result, 't-void').trueLuck).toBe(2 * (1 + 2));
		expect(petOf(result, 't-legendary').trueLuck).toBe(1);
	});

	it('adds scheduled pets only to matching eggs', () => {
		const testEngine = fixture((d) => {
			d.injections.push({
				id: 'test-injection',
				name: 'Test Injection',
				pets: [{ id: 't-secret', chance: 1e-6 }],
				schedule: [{ date: '2026-10-22', pet: 't-secret', eggs: { ids: ['t-egg'] } }]
			});
		});
		const scheduled = testEngine.calculateEgg('t-egg', { date: DATE });
		expect(petOf(scheduled, 't-secret').injectedBy).toBe('test-injection');
		const other = testEngine.calculateEgg('t-secrets', { date: DATE });
		expect(petOf(other, 't-secret').injectedBy).toBeUndefined();
	});

	it('applies stat stages in configured order and interpolates counted sources', () => {
		const testEngine = fixture((d) => {
			d.stats.push({
				id: 'test-stat',
				name: 'Test Stat',
				initial: 1,
				stages: [
					{ id: 'test-add', op: 'add' },
					{ id: 'test-group', op: 'multiplyBySum', initial: 1 },
					{ id: 'test-post-add', op: 'add' },
					{ id: 'test-multiply', op: 'multiply' }
				]
			});
			d.sources.push({
				id: 'test-stages',
				name: 'Test Stages',
				category: 'potions',
				count: { max: 10, label: 'count' },
				effects: [
					{ stat: 'test-stat', stage: 'test-add', eggs: 'all', value: 2 },
					{
						stat: 'test-stat',
						stage: 'test-group',
						eggs: 'all',
						value: { lerp: { from: [0, 1], to: [10, 7] } }
					},
					{ stat: 'test-stat', stage: 'test-post-add', eggs: 'all', value: 3 },
					{ stat: 'test-stat', stage: 'test-multiply', eggs: 'all', value: 2 }
				]
			});
		});
		expect(
			testEngine.evaluateStat('test-stat', {
				date: DATE,
				sources: { 'test-stages': { count: 5 } }
			}).value
		).toBe(36);
	});

	it('combines independent variant chances and rejects True Luck on Infinity Eggs', () => {
		const testEngine = fixture((d) => {
			d.stats.push(
				{ id: 'test-chance-a', name: 'Chance A', initial: 0.25, stages: [] },
				{ id: 'test-chance-b', name: 'Chance B', initial: 0.4, stages: [] }
			);
			d.variants = [
				{ id: 'test-a', name: 'Test A', chanceStat: 'test-chance-a', eligible: 'all' },
				{ id: 'test-b', name: 'Test B', chanceStat: 'test-chance-b', eligible: 'all' }
			];
		});
		const result = testEngine.calculateEgg('t-secrets', { date: DATE });
		const secret = petOf(result, 't-secret');
		expect(secret.combos['test-a-test-b']).toBeCloseTo(
			secret.chance * secret.variantChances['test-a'] * secret.variantChances['test-b']
		);
		const infinityEgg = engine.data.eggs.find((egg) => egg.infinity)!;
		expect(() =>
			engine.calculateEgg(
				infinityEgg.id,
				{ infinityWorld: 'the-overworld' },
				{ trueLuck: { 'true-luck': 2 } }
			)
		).toThrow(/True Luck/);
	});

	it('requires an Infinity world and rejects unknown egg states', () => {
		const infinityEgg = engine.data.eggs.find((egg) => egg.infinity)!;
		expect(() => engine.calculateEgg(infinityEgg.id, { date: DATE })).toThrow(/infinityWorld/);
		const testEngine = fixture((d) => {
			d.eggs.find((egg) => egg.id === 't-egg')!.states = [
				{
					id: 'alternate',
					name: 'Alternate',
					tags: [],
					matchesEggId: false,
					pets: [
						{ id: 't-common', chance: 0.25 },
						{ id: 't-rare', chance: 0.75 }
					]
				}
			];
		});
		const alternate = testEngine.calculateEgg('t-egg', { date: DATE }, { state: 'alternate' });
		expect(alternate.state).toBe('alternate');
		expect(petOf(alternate, 't-common').baseChance).toBe(0.25);
		expect(() => testEngine.calculateEgg('t-egg', { date: DATE }, { state: 'unknown' })).toThrow(
			/no state/
		);
	});

	it('averages a one-egg batch bonus and a variant guarantee without boosting ineligible pets', () => {
		const testEngine = fixture((d) => {
			d.eggs.find((egg) => egg.id === 't-egg')!.pets = [
				{ id: 't-common', chance: 0.5 },
				{ id: 't-legendary', chance: 0.5 }
			];
			d.stats.push({ id: 't-variant', name: 'Test', initial: 0.25, stages: [] });
			d.variants = [
				{
					id: 't-special',
					name: 'Special',
					chanceStat: 't-variant',
					eligible: { rarities: ['legendary'] }
				}
			];
			d.poolRules = [
				{ id: 't-boost', name: 'Boost', stat: 'luck', pets: { rarities: ['legendary'] } }
			];
			const when = { eggs: { ids: ['t-egg'] } };
			d.mechanics.periodic = [
				{
					id: 't-burst',
					name: 'Burst',
					trigger: 'batch',
					every: 4,
					affects: 'oneEgg',
					when,
					effect: { type: 'multiplyStat', stat: 'luck', value: 3 }
				},
				{
					id: 't-guarantee',
					name: 'Guarantee',
					trigger: 'egg',
					every: 4,
					when,
					effect: { type: 'guaranteeVariant', variant: 't-special' }
				}
			];
		});
		const result = testEngine.calculateEgg('t-egg', { date: DATE, eggsPerHatch: 2 });
		const legendary = petOf(result, 't-legendary');
		expect(legendary.chance).toBeCloseTo((3 * 0.5 + 0.75) / 4);
		expect(legendary.combos['t-special']).toBeCloseTo((legendary.chance * (1 + 3 * 0.25)) / 4);
		expect(petOf(result, 't-common').combos['t-special']).toBe(0);
	});

	it('boosts an Infinity rarity once, then splits its share by pooled pet weights', () => {
		const testEngine = fixture((d) => {
			d.worlds.push({ id: 't-world', name: 'Test World' });
			d.poolRules = [
				{ id: 't-boost', name: 'Boost', stat: 'luck', pets: { rarities: ['secret'] } }
			];
			d.eggs.push(
				{
					id: 't-source',
					name: 'Test Source',
					tags: [],
					infinityPool: 't-world',
					pets: [
						{ id: 't-common', chance: 0.6 },
						{ id: 't-secret', chance: 0.1 },
						{ id: 't-void', chance: 0.3 }
					]
				},
				{
					id: 't-infinity',
					name: 'Test Infinity',
					tags: [],
					pets: [],
					infinity: {
						rarities: [
							{ rarity: 'common', chance: 0.8 },
							{ rarity: 'secret', chance: 0.2 }
						],
						rarityRules: ['t-boost']
					}
				}
			);
		});
		const result = testEngine.calculateEgg('t-infinity', {
			infinityWorld: 't-world',
			date: DATE,
			manualStats: { luck: 2 }
		});
		expect(chanceOf(result, 't-common')).toBeCloseTo(2 / 3);
		expect(chanceOf(result, 't-secret')).toBeCloseTo(1 / 12);
		expect(chanceOf(result, 't-void')).toBeCloseTo(1 / 4);
	});
});

it('rolls a second Super enchant only from families not selected for the first slot', () => {
	const enchants = [
		{ id: 'a', family: 'a', weight: 2 },
		{ id: 'a-plus', family: 'a', weight: 1 },
		{ id: 'b', family: 'b', weight: 3 }
	].map((e) => ({ ...e, name: e.id, effect: { stat: 't-stat', value: 1, unit: 'percent' } }));
	expect(superEnchantChances(enchants, { shiny: false }).a.anySlot).toBeCloseTo(1 / 3);
	const shiny = superEnchantChances(enchants, { shiny: true });
	expect(shiny.a.firstSlot).toBeCloseTo(1 / 3);
	expect(shiny.a.anySlot).toBeCloseTo(2 / 3);
	expect(shiny.b.anySlot).toBeCloseTo(1);
});

describe('hatch timing', () => {
	it('converts hatch speed and batch size to throughput and expected time', () => {
		const baseSeconds = data.mechanics.hatch.baseSeconds;
		const selection = { date: DATE };
		const baseSpeed = engine.evaluateStat('hatchSpeed', selection).value;
		expect(engine.eggsPerSecond(selection)).toBeCloseTo(baseSpeed / baseSeconds);
		expect(
			engine.eggsPerSecond({
				date: DATE,
				eggsPerHatch: 3,
				manualStats: { hatchSpeed: 2 }
			})
		).toBeCloseTo((2 * 3) / baseSeconds);
		expect(meanSecondsToHatch(0.01, 2)).toBe(50);
		expect(secondsForConfidence(0.5, 1, 0.75)).toBe(2);
		expect(meanSecondsToHatch(0, 1)).toBe(Infinity);
	});

	it('measures first success in completed batches rather than individual egg intervals', () => {
		const rate = 6 / 4.5;
		expect(meanSecondsToHatch(0.4, rate, 6)).toBeCloseTo(4.5 / (1 - 0.6 ** 6), 12);
		expect(secondsForConfidence(0.4, rate, 0.5, 6)).toBe(4.5);
		expect(secondsForConfidence(0.4, 1 / 4.5, 0.5)).toBe(9);
		expect(secondsForConfidence(0.25, 1, 0.578125)).toBe(3);
		expect(secondsForConfidence(0.23, 1, 0.23)).toBe(1);
		expect(secondsForConfidence(1, rate, 1, 6)).toBe(4.5);
		expect(secondsForConfidence(0.4, rate, 1, 6)).toBe(Infinity);
	});

	it('counts only full cycles within a session and preserves very rare probabilities', () => {
		expect(chanceWithinSeconds(1, 6 / 4.5, 6, 4.49)).toBe(0);
		expect(chanceWithinSeconds(0.4, 6 / 4.5, 6, 9)).toBeCloseTo(1 - 0.6 ** 12, 12);
		expect(chanceWithinSeconds(1e-24, 6 / 4.5, 6, 9) / 1e-24).toBeCloseTo(12, 12);
		expect(chanceWithinSeconds(1, 0, 6, 3600)).toBe(0);
	});
});
