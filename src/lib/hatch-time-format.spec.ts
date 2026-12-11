import { describe, expect, it } from 'vitest';
import { formatHatchTime } from './hatch-time-format.js';
import { HATCH_TIME_OPTIONS } from './hatch-time-options.js';

describe('formatHatchTime', () => {
	it.each([
		[0, '0.0s'],
		[6.9, '6.9s'],
		[6, '6.0s'],
		[0.12345, '0.1s'],
		[59.94, '59.9s'],
		[59.95, '1m'],
		[59.9999, '1m'],
		[90, '1m 30s'],
		[135.2, '2m 15s'],
		[135.8, '2m 16s'],
		[3_600, '1h'],
		[86_400, '1d'],
		[604_800, '1w'],
		[31_536_000, '1y'],
		[297 * 31_536_000 + 604_800, '297y 1w'],
		[297 * 31_536_000 + 3 * 86_400, '297y 3d'],
		[31_536_000 + 3_600 + 40 * 60, '1y 2h'],
		[3_600 + 59 * 60 + 30, '2h'],
		[604_800 + 6 * 86_400 + 12 * 3_600, '2w'],
		[364 * 86_400 + 23 * 3_600 + 30 * 60, '1y'],
		[60 + 0.2, '1m'],
		[Infinity, ''],
		[NaN, '']
	])('formats %s seconds as %s', (seconds, expected) => {
		expect(formatHatchTime(seconds, 'en')).toBe(expected);
	});

	it('uses locale formatting for grouped numbers and fractional seconds', () => {
		expect(formatHatchTime(1_234 * 31_536_000 + 3 * 86_400, 'de')).toBe('1.234 J 3 T');
		expect(formatHatchTime(6.9, 'de')).toBe('6,9 Sek.');
		expect(formatHatchTime(90, 'fr')).toBe('1min 30s');
	});

	it('keeps very large finite durations finite', () => {
		expect(formatHatchTime(Number.MAX_VALUE, 'en')).not.toContain('∞');
	});

	describe('range hatch time', () => {
		const range = HATCH_TIME_OPTIONS.find((option) => option.id === 'range')!;

		it('separates formatted times with a spaced ASCII hyphen', () => {
			expect(range.format(0.5, 1)).toBe('1.0s - 3.3s');
		});

		it('returns no estimate if a time is unavailable', () => {
			expect(range.format(0, 1)).toBe('');
			expect(range.format(Number.MIN_VALUE, 1)).toBe('');
		});
	});
});
