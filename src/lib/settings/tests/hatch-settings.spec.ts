import { describe, expect, it } from 'vitest';
import { createEngine, loadGameData, type EggDef } from '#lib/calc/index.js';
import {
	defaultSettings,
	MAX_EGGS_PER_HATCH,
	sanitizeEggsPerHatch,
	sanitizeManualStat,
	sectionRows,
	selectValue,
	setCount,
	setPetAggregates,
	setSelectValue,
	toSelection,
	type SelectRow
} from '../hatch-settings';

const data = loadGameData();

describe('hatch settings', () => {
	it('creates independent defaults with a valid egg and world', () => {
		const first = defaultSettings();
		const second = defaultSettings();
		expect(data.eggs.some((egg) => egg.id === first.egg)).toBe(true);
		expect(data.worlds.some((world) => world.id === first.infinityWorld)).toBe(true);
		expect(second.sources).not.toBe(first.sources);
	});

	it('sanitizes hatch counts and aggregate selections', () => {
		expect(sanitizeEggsPerHatch(0)).toBe(1);
		expect(sanitizeEggsPerHatch(null)).toBe(1);
		expect(sanitizeEggsPerHatch(7.9)).toBe(7);
		expect(sanitizeEggsPerHatch(MAX_EGGS_PER_HATCH + 1)).toBe(MAX_EGGS_PER_HATCH);
		expect(sanitizeEggsPerHatch(Infinity)).toBe(1);
		const settings = defaultSettings();
		setPetAggregates(settings, ['infinity', 'unknown', 'infinity']);
		expect(settings.petAggregates).toEqual(['infinity']);
	});

	it('sanitizes manual stats to positive whole numbers', () => {
		expect(sanitizeManualStat(2.7)).toBe(2);
		expect(sanitizeManualStat(0)).toBeUndefined();
		expect(sanitizeManualStat(-5)).toBeUndefined();
		expect(sanitizeManualStat(Infinity)).toBeUndefined();
		expect(sanitizeManualStat(null)).toBeUndefined();
	});

	it('applies a custom rift value and clears it when disabled', () => {
		const egg = data.eggs.find((entry) => entry.tags.includes('riftable')) as EggDef;
		const row = sectionRows(data, egg, ['rifts']).find((entry) => entry.id === 'rift') as SelectRow;
		const settings = defaultSettings();
		const engine = createEngine(data);
		const luck = () => engine.calculateEgg(egg.id, toSelection(data, settings)).stats.luck;
		const base = luck();
		setSelectValue(settings, row, 'custom-rift');
		setCount(settings, row.other!, 25.7);
		expect(selectValue(settings, row)).toBe('custom-rift');
		expect(luck()).toBeCloseTo(base + 25);
		setSelectValue(settings, row, '');
		expect(luck()).toBeCloseTo(base);
	});
});
