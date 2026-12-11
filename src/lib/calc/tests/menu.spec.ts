import { describe, expect, it } from 'vitest';
import {
	calculateMenuDisplay,
	createEngine,
	formatMenuValue,
	loadGameData,
	menuInputToStat,
	menuWorld,
	type Selection
} from '../index';

const engine = createEngine(loadGameData());
const DATE = new Date('2026-10-22T12:00:00Z');

function menu(sources: Selection['sources'], egg?: string, extra: Selection = {}, world?: string) {
	const lines = calculateMenuDisplay(engine, { date: DATE, ...extra, sources }, { egg, world });
	return Object.fromEntries(lines.map((l) => [l.id, l.text]));
}

function main(statId: string, sources: Selection['sources'], egg?: string, extra: Selection = {}) {
	return engine.evaluateStat(statId, { date: DATE, ...extra, sources }, { egg }).value;
}

describe('debug menu display', () => {
	it('shows base values with no buffs', () => {
		expect(menu({}, 'common-egg')).toEqual({
			luck: '+0%',
			infinityLuck: '1.00x',
			secretLuck: '1x',
			shinyChance: '1 / 40',
			mythicChance: '1 / 100',
			hatchSpeed: '100%'
		});
	});

	it('evaluates event eggs as if the player were in The Overworld', () => {
		const sources = { 'the-overworld-index': { options: ['normal'] } };
		expect(menuWorld(engine, {}, { egg: 'santa-egg' })).toBe('the-overworld');
		expect(main('luck', sources, 'santa-egg')).toBe(1);
		expect(menu(sources, 'santa-egg').luck).toBe('+50%');
	});

	it('hides egg-targeted buffs that the real roll applies', () => {
		const sources = { 'aurora-elixir': true };
		expect(main('luck', sources, 'starlight-egg')).toBeCloseTo(3);
		expect(menu(sources, 'starlight-egg').luck).toBe('+0%');
	});

	it('never includes rift luck', () => {
		const sources = { rift: { level: '10x' } };
		expect(main('luck', sources, 'rainbow-egg')).toBeCloseTo(11);
		expect(menu(sources, 'rainbow-egg').luck).toBe('+0%');
	});

	it("uses the world egg's world, the Infinity Egg's selected world, or an explicit world", () => {
		const sources = { 'minigame-paradise-index': { options: ['normal'] } };
		expect(menuWorld(engine, {}, { egg: 'showman-egg' })).toBe('minigame-paradise');
		expect(menuWorld(engine, { infinityWorld: 'seven-seas' }, { egg: 'infinity-egg' })).toBe(
			'seven-seas'
		);
		expect(menuWorld(engine, {}, { egg: 'common-egg', world: 'seven-seas' })).toBe('seven-seas');
		expect(menu(sources, 'showman-egg').luck).toBe('+50%');
		expect(menu(sources, 'infinity-egg', { infinityWorld: 'seven-seas' }).luck).toBe('+0%');
		const seas = { 'seven-seas-index': { options: ['normal'] } };
		expect(menu(seas, 'showman-egg').luck).toBe('+0%');
		expect(menu(seas, 'infinity-egg', { infinityWorld: 'seven-seas' }).luck).toBe('+50%');
		expect(menu(seas, 'common-egg', {}, 'seven-seas').luck).toBe('+50%');
	});

	it('uses Hollygala for menu Infinity Luck only in The Overworld', () => {
		const sources = { 'ultra-infinity-elixir': true };
		expect(menu(sources, 'common-egg').infinityLuck).toBe('1.50x');
		expect(menu(sources, 'santa-egg').infinityLuck).toBe('1.50x');
		expect(main('infinityLuck', sources, 'santa-egg')).toBe(1.5);
		expect(menu(sources, 'showman-egg').infinityLuck).toBe('1.00x');
		const lines = calculateMenuDisplay(engine, { date: DATE, sources }, { egg: 'common-egg' });
		expect(lines.find((l) => l.id === 'infinityLuck')!.egg).toBe('hollygala-egg');
		expect(menu(sources, 'common-egg', {}, 'seven-seas').infinityLuck).toBe('1.00x');
	});

	it('excludes Christmas Infinity upgrades from the menu but applies them to rolls and manual readings', () => {
		const sources = {
			'ultra-infinity-elixir': true,
			'christmas-infinity-luck-upgrade': { level: 'level-7' }
		};
		expect(menu(sources, 'hollygala-egg').infinityLuck).toBe('1.50x');
		expect(main('infinityLuck', sources, 'hollygala-egg')).toBeCloseTo(1.95);
		expect(
			main('infinityLuck', sources, 'hollygala-egg', { manualStats: { infinityLuck: 1.5 } })
		).toBeCloseTo(1.95);
		expect(main('infinityLuck', sources, 'common-egg')).toBe(1);
	});

	it('shows the Infinity Elixir doubling every line it affects', () => {
		expect(menu({ 'infinity-elixir': true }, 'common-egg')).toEqual({
			luck: '+100%',
			infinityLuck: '1.00x',
			secretLuck: '2x',
			shinyChance: '1 / 20',
			mythicChance: '1 / 50',
			hatchSpeed: '200%'
		});
		expect(menu({ 'infinity-elixir': true, 'secret-elixir': true }, 'common-egg').secretLuck).toBe(
			'4x'
		);
		expect(
			menu({ 'infinity-elixir': true, 'super-secret-elixir': true }, 'common-egg').secretLuck
		).toBe('4x');
	});

	it('ignores manual stats', () => {
		expect(menu({}, 'common-egg', { manualStats: { luck: 5 } }).luck).toBe('+0%');
	});

	it('uses the configured Infinity Elixir effects for display and manual correction', () => {
		const data = structuredClone(loadGameData());
		const elixir = data.sources.find((source) => source.id === 'infinity-elixir')!;
		for (const effect of elixir.effects.filter((effect) => effect.stat === 'secretLuck')) {
			effect.value = 3;
		}
		const configured = createEngine(data);
		const selection = { date: DATE, sources: { 'infinity-elixir': true } };
		const line = calculateMenuDisplay(configured, selection, { egg: 'common-egg' }).find(
			(entry) => entry.id === 'secretLuck'
		)!;
		expect(line.text).toBe('3x');
		expect(configured.evaluateStat('secretLuck', selection).value).toBe(1);
		expect(
			configured.evaluateStat('secretLuck', { ...selection, manualStats: { secretLuck: 3 } }).value
		).toBe(1);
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
	const lines = loadGameData().menuDisplay.lines;
	const line = (id: string) => lines.find((l) => l.id === id)!;

	it('converts menu readings into stat values', () => {
		expect(menuInputToStat(line('luck'), 250)).toBe(3.5);
		expect(menuInputToStat(line('shinyChance'), 20)).toBe(0.05);
		expect(menuInputToStat(line('hatchSpeed'), 150)).toBe(1.5);
	});

	it('replaces computed stats but keeps stages hidden from the menu', () => {
		const manual: Selection = { manualStats: { luck: 3.5, shinyChance: 0.05 } };
		const rift = { rift: { level: '10x' } };
		expect(main('luck', rift, 'rainbow-egg', manual)).toBeCloseTo(13.5);
		expect(main('luck', rift, 'common-egg', manual)).toBeCloseTo(3.5);
		expect(main('shinyChance', { 'infinity-elixir': true }, 'common-egg', manual)).toBe(0.05);
	});

	it('removes the debug-only Infinity Elixir multiplier from manual Secret Luck', () => {
		const manual: Selection = { manualStats: { secretLuck: 4 } };
		const sources = { 'infinity-elixir': true, 'secret-elixir': true };
		expect(main('secretLuck', sources, 'common-egg', manual)).toBe(2);
		expect(main('secretLuck', {}, 'common-egg', manual)).toBe(4);
	});

	it('drives pet chances like the equivalent computed luck', () => {
		const viaSource = engine.calculateEgg('common-egg', {
			date: DATE,
			sources: { 'the-overworld-index': { options: ['normal'] } }
		});
		const viaManual = engine.calculateEgg('common-egg', {
			date: DATE,
			manualStats: { luck: 1.5 }
		});
		viaSource.pets.forEach((p, i) => expect(viaManual.pets[i].chance).toBeCloseTo(p.chance, 12));
	});
});
