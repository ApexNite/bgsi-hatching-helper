import { describe, expect, it } from 'vitest';
import {
	calculateMenuDisplay,
	createEngine,
	formatMenuValue,
	loadGameData,
	menuInputToStat,
	type Selection
} from '../index';
import { calculateStatsSummary } from '../summary';

describe('debug menu display', () => {
	it('uses the selected hatchable pool for Lucky Streak without applying egg-specific buffs', () => {
		const data = structuredClone(loadGameData());
		data.sources = data.sources.filter((source) =>
			['pets-mastery', 'lucky-streak'].includes(source.id)
		);
		data.sources.push({
			id: 'test-egg-buff',
			name: 'Test Egg Buff',
			category: 'test',
			automatic: true,
			effects: [{ stat: 'luck', stage: 'add', eggs: { ids: ['test-egg'] }, value: 2 }]
		});
		data.pets.push(
			{ id: 'test-common', name: 'Common', rarity: 'common', tags: [] },
			{ id: 'test-legendary', name: 'Legendary', rarity: 'legendary', tags: [] },
			{ id: 'test-injected', name: 'Injected', rarity: 'legendary', tags: [] }
		);
		data.eggs.push({
			id: 'test-egg',
			name: 'Test Egg',
			tags: [],
			pets: [
				{ id: 'test-common', chance: 1 },
				{ id: 'test-legendary', chance: 0 }
			],
			states: [
				{
					id: 'legendary',
					name: 'Legendary',
					tags: [],
					matchesEggId: true,
					pets: [{ id: 'test-legendary', chance: 1 }]
				}
			]
		});
		data.eggs.push(
			{
				id: 'test-infinity',
				name: 'Test Infinity Egg',
				tags: [],
				pets: [],
				infinity: { rarities: [{ rarity: 'legendary', chance: 1 }], rarityRules: [] }
			},
			{
				id: 'test-infinity-source',
				name: 'Test Infinity Source',
				tags: [],
				infinityPool: 'test-world',
				pets: [{ id: 'test-legendary', chance: 1 }]
			}
		);
		data.injections = [
			{
				id: 'test-injection',
				name: 'Test Injection',
				pets: [{ id: 'test-injected', chance: 0.01 }],
				schedule: []
			}
		];
		const engine = createEngine(data);
		const selection = { sources: { 'pets-mastery': { level: 'level-11' } } };
		const luck = (context: { egg?: string; state?: string }, selected: Selection = selection) =>
			calculateMenuDisplay(engine, selected, context).find((line) => line.id === 'luck')!.value;

		expect(luck({})).toBe(30);
		expect(luck({ egg: 'test-egg' })).toBe(0);
		expect(luck({ egg: 'test-egg', state: 'legendary' })).toBe(30);
		expect(
			luck(
				{ egg: 'test-egg' },
				{ ...selection, injections: { 'test-injection': ['test-injected'] } }
			)
		).toBe(30);
		expect(luck({ egg: 'test-infinity' }, { ...selection, infinityWorld: 'test-world' })).toBe(30);
		expect(luck({ egg: 'test-infinity' }, { ...selection, infinityWorld: 'other-world' })).toBe(0);

		const egg = data.eggs.find((entry) => entry.id === 'test-egg')!;
		const noLegendary = engine.calculateEgg(egg.id, selection);
		expect(calculateStatsSummary(engine, selection, egg, noLegendary, 'debug').values.luck).toBe(0);
		const result = engine.calculateEgg(egg.id, selection, { state: 'legendary' });
		expect(calculateStatsSummary(engine, selection, egg, result, 'debug').values.luck).toBeCloseTo(
			30
		);
	});

	it('shows configured readings while excluding corrections from computed and manual stats', () => {
		const data = structuredClone(loadGameData());
		data.sources = [
			{
				id: 'test-display-source',
				name: 'Test Display Source',
				category: 'test',
				effects: [
					{ stat: 'test-display-stat', stage: 'multiply', eggs: 'all', value: 3 },
					{ stat: 'test-display-stat', stage: 'debugCorrection', eggs: 'all', value: 3 }
				]
			}
		];
		data.stats.push({
			id: 'test-display-stat',
			name: 'Test Display Stat',
			initial: 1,
			stages: [
				{ id: 'multiply', op: 'multiply' },
				{ id: 'debugCorrection', op: 'divide' }
			]
		});
		data.menuDisplay.lines.push({
			id: 'test-display-stat',
			stat: 'test-display-stat',
			excludeStages: ['debugCorrection'],
			format: { type: 'multiplier', decimals: 3, trimZeros: true }
		});
		const configured = createEngine(data);
		const selection = { sources: { 'test-display-source': true } };
		const line = calculateMenuDisplay(configured, selection).find(
			(entry) => entry.id === 'test-display-stat'
		)!;
		expect(line.text).toBe('3x');
		expect(configured.evaluateStat('test-display-stat', selection).value).toBe(1);
		expect(
			configured.evaluateStat('test-display-stat', {
				...selection,
				manualStats: { 'test-display-stat': 3 }
			}).value
		).toBe(1);
		expect(
			calculateMenuDisplay(configured, {
				...selection,
				manualStats: { 'test-display-stat': 9 }
			}).find((entry) => entry.id === 'test-display-stat')!.text
		).toBe('3x');
	});
});

describe('menu formatting', () => {
	it('matches the game formats', () => {
		expect(formatMenuValue({ type: 'multiplier', decimals: 3, trimZeros: true }, 1.25).text).toBe(
			'1.25x'
		);
		expect(formatMenuValue({ type: 'multiplier', decimals: 3, trimZeros: true }, 2).text).toBe(
			'2x'
		);
		expect(formatMenuValue({ type: 'oneIn' }, 3, 0.025).text).toBe('1 / 13');
		expect(formatMenuValue({ type: 'percent', rounding: 'round' }, 15).text).toBe('1,500%');
		expect(formatMenuValue({ type: 'percent', rounding: 'round' }, 15, 1, 'de-DE').text).toBe(
			'1.500 %'
		);
		expect(formatMenuValue({ type: 'multiplier', decimals: 2 }, 1.25, 1, 'de-DE').text).toBe(
			'1,25x'
		);
		expect(formatMenuValue({ type: 'percentAboveOne', rounding: 'floor' }, 1.239).value).toBe(23);
	});
});

describe('manual stats', () => {
	it('converts menu readings into stat values', () => {
		expect(
			menuInputToStat(
				{ id: 'luck', stat: 'luck', format: { type: 'percentAboveOne', rounding: 'floor' } },
				250
			)
		).toBe(3.5);
		expect(
			menuInputToStat(
				{ id: 'chance', stat: 'chance', format: { type: 'percent', rounding: 'round' } },
				20
			)
		).toBe(0.2);
		expect(
			menuInputToStat(
				{ id: 'speed', stat: 'speed', format: { type: 'multiplier', decimals: 2 } },
				1.5
			)
		).toBe(1.5);
		expect(menuInputToStat({ id: 'odds', stat: 'odds', format: { type: 'oneIn' } }, 4)).toBe(0.25);
	});
});
