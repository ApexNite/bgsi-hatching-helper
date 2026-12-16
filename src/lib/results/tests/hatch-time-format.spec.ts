import { describe, expect, it } from 'vitest';
import { formatHatchTime } from '../hatch-time-format.js';
import { HATCH_TIME_OPTIONS } from '../hatch-time-options.js';

describe('formatHatchTime', () => {
	it.each([
		[0, '0.0s'],
		[6.9, '6.9s'],
		[59.95, '1m'],
		[90, '1m 30s'],
		[3_600 + 59 * 60 + 30, '2h'],
		[364 * 86_400 + 23 * 3_600 + 30 * 60, '1y'],
		[Infinity, '']
	])('formats %s seconds as %s', (seconds, expected) => {
		expect(formatHatchTime(seconds, 'en')).toBe(expected);
	});

	it('uses locale formatting for grouped numbers and fractional seconds', () => {
		expect(formatHatchTime(1_234 * 31_536_000 + 3 * 86_400, 'de')).toBe('1.234 J 3 T');
		expect(formatHatchTime(6.9, 'de')).toBe('6,9 Sek.');
		expect(formatHatchTime(90, 'fr')).toBe('1min 30s');
	});

	it('uses localized compact notation for unrealistically large estimates', () => {
		const year = 31_536_000;
		expect(formatHatchTime(999_999 * year, 'en')).toBe('999,999y');
		expect(formatHatchTime(1_000_000 * year, 'en')).toBe('1My');
		expect(formatHatchTime(12_345_678 * year, 'de')).toBe('12,3 Mio. J');
	});

	it('keeps very large finite durations finite', () => {
		expect(formatHatchTime(Number.MAX_VALUE, 'en')).not.toContain('∞');
	});

	describe('range hatch time', () => {
		const range = HATCH_TIME_OPTIONS.find((option) => option.id === 'range')!;

		it('returns no estimate if a time is unavailable', () => {
			expect(range.format(0, 1, 6)).toBe('');
			expect(range.format(Number.MIN_VALUE, 1, 6)).toBe('');
		});
	});

	it('does not present a rounded session estimate as a guarantee or an unfinished batch as a drop', () => {
		const session = HATCH_TIME_OPTIONS.find((option) => option.id === 'session')!;
		expect(session.format(0, 1, 1, 60)).toBe('');
		expect(session.format(0.5, 1, 1, 60)).toBe('>99.9%');
		expect(session.format(1, 1, 1, 60)).toBe('100%');
		expect(session.format(1, 1 / 61, 1, 1)).toBe('0%');
		expect(session.format(1, 0, 1, 60)).toBe('0%');
	});

	it('compacts very small session percentages when enabled', () => {
		const session = HATCH_TIME_OPTIONS.find((option) => option.id === 'session')!;
		expect(session.format(1e-12, 1, 1, 1)).toBe('0.000000006%');
		expect(session.format(1e-12, 1, 1, 1, true)).toBe('6E-9%');
	});
});
