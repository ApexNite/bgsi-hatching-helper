import { describe, expect, it } from 'vitest';
import { formatChance } from './chance-format.js';

describe('formatChance', () => {
	it.each([
		[0, '-'],
		[1, '100%'],
		[0.123456789, '12.3457%'],
		[0.00100001, '0.100001%'],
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
		expect(formatChance(0.123456789, 'de-DE')).toBe('12,3457%');
		expect(formatChance(0.001, 'de-DE')).toBe('1 / 1.000');
	});
});
