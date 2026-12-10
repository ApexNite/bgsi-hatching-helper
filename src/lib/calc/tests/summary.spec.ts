import { describe, expect, it } from 'vitest';
import { createEngine, loadGameData, type Selection } from '../index';
import { calculateStatsSummary, type SummaryView } from '../summary';

const engine = createEngine(loadGameData());
const DATE = new Date('2026-10-22T12:00:00Z');

function summary(eggId: string, selection: Selection = {}, view: SummaryView = 'total') {
	selection = { date: DATE, ...selection };
	const egg = engine.data.eggs.find((egg) => egg.id === eggId)!;
	return calculateStatsSummary(engine, selection, egg, engine.calculateEgg(eggId, selection), view);
}

describe('stats summary', () => {
	it('uses a 4.5-second base hatch and scales throughput by batch size and speed', () => {
		const base = summary('common-egg');
		expect(base.values.hatchSpeed).toBe(100);
		expect(base.values.eggsPerSecond).toBe(1 / 4.5);
		const boosted = summary('common-egg', {
			eggsPerHatch: 7,
			sources: { 'infinity-elixir': true }
		});
		expect(boosted.values.hatchSpeed).toBe(200);
		expect(boosted.values.eggsPerSecond).toBe((2 * 7) / 4.5);
	});

	it('keeps debug-menu values separate from hidden egg bonuses', () => {
		const selection = { sources: { rift: { level: '10x' } } };
		expect(summary('rainbow-egg', selection).values.luck).toBe(1000);
		expect(summary('rainbow-egg', selection, 'debug').values.luck).toBe(0);
		const targeted = { sources: { 'aurora-elixir': true } };
		expect(summary('santa-egg', targeted).values.luck).toBe(200);
		expect(summary('santa-egg', targeted, 'debug').values.luck).toBe(0);
	});

	it('shows Infinity Elixir Secret Luck only in debug readings', () => {
		const sources = { 'infinity-elixir': true, 'secret-elixir': true };
		expect(summary('common-egg', { sources }).values.secretLuck).toBe(2);
		expect(summary('common-egg', { sources }, 'debug').values.secretLuck).toBe(4);
		const manualStats = { secretLuck: 4 };
		expect(summary('common-egg', { sources, manualStats }).values.secretLuck).toBe(2);
		expect(summary('common-egg', { sources, manualStats }, 'debug').values.secretLuck).toBe(4);
	});

	it('derives missing debug stats in world context and combines variant probabilities', () => {
		const total = summary('common-egg');
		const debug = summary('common-egg', {}, 'debug');
		expect(debug.values.celestialLuck).toBe(1);
		expect(debug.values.shinyMythic).toBeCloseTo(1 / 4000);
		expect(debug.values.xlChance).toBeCloseTo(1 / 188);
		expect(debug.xlChances.find((entry) => entry.rarity === 'common')!.chance).toBe(1 / 500000);
		expect(total.values.shinyMythic).toBe(total.values.shinyChance * total.values.mythicChance);
		const boosted = summary('common-egg', { sources: { 'xl-special-event': true } }, 'debug');
		expect(boosted.values.xlChance).toBeCloseTo(debug.values.xlChance / 1.25);
	});

	it('shows manual debug readings without reapplying hidden stages', () => {
		const selection = {
			sources: { rift: { level: '10x' } },
			manualStats: { luck: 3.5, shinyChance: 0.05, hatchSpeed: 1.5 }
		};
		expect(summary('rainbow-egg', selection, 'debug').values.luck).toBe(250);
		expect(summary('rainbow-egg', selection).values.luck).toBe(1250);
		expect(summary('rainbow-egg', selection, 'debug').values.shinyChance).toBe(0.05);
		expect(summary('rainbow-egg', selection).values.eggsPerSecond).toBe(1.5 / 4.5);
	});

	it('dims luck categories excluded by Infinity rules and unavailable variants', () => {
		const infinity = summary('infinity-egg', { infinityWorld: 'the-overworld' });
		expect(infinity.applicable.luck).toBe(true);
		expect(infinity.applicable.secretLuck).toBe(false);
		expect(infinity.applicable.celestialLuck).toBe(false);
		expect(infinity.applicable.infinityLuck).toBe(false);
		const common = summary('common-egg');
		expect(common.applicable.luck).toBe(true);
		expect(common.applicable.shinyChance).toBe(false);
		expect(common.applicable.mythicChance).toBe(true);
		expect(common.applicable.xlChance).toBe(false);
		expect(
			summary('common-egg', { sources: { 'xl-global-event': true } }).applicable.xlChance
		).toBe(true);
	});

	it('caps variant probabilities before computing Shiny Mythic and XL chances', () => {
		const boosted = summary('common-egg', {
			manualStats: { shinyChance: 2, mythicChance: 3, xlChance: 1_000_000 }
		});
		expect(boosted.values.shinyMythic).toBe(1);
		expect(boosted.xlChances.every((entry) => entry.chance === 1)).toBe(true);
	});
});
