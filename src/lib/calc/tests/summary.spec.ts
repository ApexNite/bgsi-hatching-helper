import { describe, expect, it } from 'vitest';
import { createEngine, loadGameData, type Selection } from '../index';
import { calculateStatsSummary } from '../summary';

const DATE = new Date('2026-10-22T12:00:00Z');
const data = structuredClone(loadGameData());
const eggId = 'summary-test-egg';
data.eggs.push({
	id: eggId,
	name: 'Summary Test Egg',
	tags: [],
	pets: [{ id: data.pets[0].id, chance: 1 }]
});
data.sources = [];
data.injections = [];
data.poolRules = [];
data.trueLuck = [];
data.mechanics.periodic = [];
for (const egg of data.eggs) {
	delete egg.poolStatCaps;
	if (egg.infinity) egg.infinity.rarityRules = [];
}
data.variants = [
	{
		id: 'xl',
		name: 'Test XL',
		chanceStat: 'xlChance',
		eligible: 'all',
		baseByRarity: { secret: 1 }
	}
];
const engine = createEngine(data);

function summary(selection: Selection = {}) {
	const selected = { date: DATE, ...selection };
	const egg = engine.data.eggs.find((entry) => entry.id === eggId)!;
	const result = engine.calculateEgg(eggId, selected);
	return calculateStatsSummary(engine, selected, egg, result, 'total');
}

describe('stats summary', () => {
	it('caps luck in the total view only, without changing raw stats', () => {
		const selection = { date: DATE, manualStats: { luck: 8, secretLuck: 3 } };
		const egg = data.eggs.find((entry) => entry.id === eggId)!;
		const result = engine.calculateEgg(eggId, selection);
		const capped = { ...egg, poolStatCaps: { luck: 5, secretLuck: 2 } };
		const uncapped = { luck: 700, secretLuck: 3 };
		expect(calculateStatsSummary(engine, selection, capped, result, 'total').values).toMatchObject({
			luck: 400,
			secretLuck: 2
		});
		expect(calculateStatsSummary(engine, selection, capped, result, 'debug').values).toMatchObject(
			uncapped
		);
		expect(calculateStatsSummary(engine, selection, egg, result, 'total').values).toMatchObject(
			uncapped
		);
	});

	it('derives throughput from hatch speed, batch size, and configured base duration', () => {
		const base = summary();
		expect(base.applicable.xlChance).toBe(true);
		const baseSeconds = engine.data.mechanics.hatch.baseSeconds;
		expect(base.values.eggsPerSecond).toBe(base.values.hatchSpeed / 100 / baseSeconds);

		const manualSpeed = summary({
			eggsPerHatch: 7,
			manualStats: { hatchSpeed: 2 }
		});
		expect(manualSpeed.values.eggsPerSecond).toBe((2 * 7) / baseSeconds);
	});

	it('uses the actual hatch speed for throughput in both views', () => {
		const selection = { date: DATE, eggsPerHatch: 7 };
		const egg = engine.data.eggs.find((entry) => entry.id === eggId)!;
		const result = engine.calculateEgg(eggId, selection);
		result.stats.hatchSpeed = 1.23456;
		const total = calculateStatsSummary(engine, selection, egg, result, 'total');
		const debug = calculateStatsSummary(engine, selection, egg, result, 'debug');

		expect(debug.values.hatchSpeed).not.toBe(total.values.hatchSpeed);
		expect(debug.values.eggsPerSecond).toBe(total.values.eggsPerSecond);
		expect(debug.values.eggsPerSecond).toBe((1.23456 * 7) / data.mechanics.hatch.baseSeconds);
	});

	it('clamps variant probabilities before computing combined chances', () => {
		const high = summary({
			manualStats: { shinyChance: 2, mythicChance: 3, xlChance: 1_000_000 }
		});
		expect(high.values.shinyMythic).toBe(1);
		expect(high.values.shinyChance).toBe(1);
		expect(high.values.mythicChance).toBe(1);
		expect(high.xlChances.find((entry) => entry.rarity === 'secret')!.chance).toBe(1);
		expect(high.values.xlChance).toBe(1);

		const low = summary({ manualStats: { shinyChance: -1, mythicChance: 2, xlChance: -1 } });
		expect(low.values.shinyChance).toBe(0);
		expect(low.values.shinyMythic).toBe(0);
		expect(low.values.xlChance).toBe(0);
	});
});
