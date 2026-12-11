import { describe, expect, it } from 'vitest';
import { formatChance } from './chance-format.js';

describe('formatChance', () => {
	it.each([
		[0, '-'],
		[1, '100%'],
		[0.123456789, '12.3%'],
		[0.1, '10%'],
		[0.09999, '10%'],
		[0.098765, '9.88%'],
		[0.095, '9.5%'],
		[0.015, '1.5%'],
		[0.01, '1%'],
		[0.00999, '1%'],
		[0.0099, '0.99%'],
		[0.001234, '0.12%'],
		[0.00100001, '0.1%'],
		[0.001, '1 / 1,000'],
		[0.000999, '1 / 1,001'],
		[0.000000001, '1 / 1,000,000,000']
	])('formats probability %s as %s', (chance, expected) => {
		expect(formatChance(chance)).toBe(expected);
	});

	it.each([NaN, Infinity, -Infinity, -0.001, 1.001])('rejects invalid probability %s', (chance) => {
		expect(() => formatChance(chance)).toThrow(RangeError);
	});

	it('formats numbers using the selected locale', () => {
		expect(formatChance(0.123456789, 'de-DE')).toBe('12,3 %');
		expect(formatChance(0.095, 'de-DE')).toBe('9,5 %');
		expect(formatChance(0.001234, 'de-DE')).toBe('0,12 %');
		expect(formatChance(0.001, 'de-DE')).toBe('1 / 1.000');
	});

	it('forces percent or fraction formatting when selected', () => {
		expect(formatChance(0.0001, 'en', 'percent')).toBe('0.01%');
		expect(formatChance(0.001, 'en', 'percent')).toBe('0.1%');
		expect(formatChance(0.000000001, 'en', 'percent')).toBe('0.0000001%');
		expect(formatChance(0.123456789, 'en', 'percent')).toBe('12.3%');
		expect(formatChance(0.1, 'en', 'fraction')).toBe('1 / 10');
		expect(formatChance(1, 'en', 'fraction')).toBe('1 / 1');
		expect(formatChance(0, 'en', 'percent')).toBe('-');
		expect(formatChance(0, 'en', 'fraction')).toBe('-');
	});
});
