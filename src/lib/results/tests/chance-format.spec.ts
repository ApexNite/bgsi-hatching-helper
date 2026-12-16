import { describe, expect, it } from 'vitest';
import { formatChance } from '../chance-format.js';

describe('formatChance', () => {
	it.each([
		[0, '-'],
		[1, '100%'],
		[0.123456789, '12.3%'],
		[0.001234, '0.12%'],
		[0.00100001, '0.1%'],
		[0.001, '1 / 1,000'],
		[0.000000001, '1 / 1,000,000,000'],
		[1 / 10_000_000_000_000, '1 / 10T']
	])('formats probability %s as %s', (chance, expected) => {
		expect(formatChance(chance)).toBe(expected);
	});

	it('rejects invalid probabilities', () => {
		for (const chance of [NaN, Infinity, -0.001, 1.001])
			expect(() => formatChance(chance)).toThrow(RangeError);
	});

	it('formats numbers using the selected locale', () => {
		expect(formatChance(0.123456789, 'de-DE')).toBe('12,3 %');
		expect(formatChance(0.095, 'de-DE')).toBe('9,5 %');
		expect(formatChance(0.001234, 'de-DE')).toBe('0,12 %');
		expect(formatChance(0.001, 'de-DE')).toBe('1 / 1.000');
		expect(formatChance(1 / 12_345_678_901_234, 'de')).toBe('1 / 12,3 Bio.');
	});

	it('forces percent or fraction formatting when selected', () => {
		expect(formatChance(0.0001, 'en', 'percent')).toBe('0.01%');
		expect(formatChance(0.001, 'en', 'percent')).toBe('0.1%');
		expect(formatChance(0.000000001, 'en', 'percent')).toBe('0.0000001%');
		expect(formatChance(0.123456789, 'en', 'percent')).toBe('12.3%');
		expect(formatChance(0.1, 'en', 'fraction')).toBe('1 / 10');
		expect(formatChance(1, 'en', 'fraction')).toBe('1 / 1');
		expect(formatChance(1 / 12_345_678, 'en', 'fraction')).toBe('1 / 12,345,678');
		expect(formatChance(0, 'en', 'percent')).toBe('-');
		expect(formatChance(0, 'en', 'fraction')).toBe('-');
	});

	it('adds locale-aware compacting without changing the selected chance style', () => {
		expect(formatChance(0.1, 'en', 'auto', true)).toBe('10%');
		expect(formatChance(1 / 1_000_000, 'en', 'auto', true)).toBe('1 / 1M');
		expect(formatChance(0.000000001, 'de', 'percent', true)).toBe('1E-7 %');
	});
});
