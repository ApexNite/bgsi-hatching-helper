import { describe, expect, it } from 'vitest';
import { formatSummaryNumber } from '../summary-format';
import type { SummaryStatId, SummaryView } from '../summary';

describe('stats summary formatting', () => {
	it.each<{
		id: SummaryStatId;
		value: number;
		total: string;
		debug: string;
	}>([
		{ id: 'luck', value: 123.12, total: '123%', debug: '123%' },
		{ id: 'secretLuck', value: 1.23456, total: '1.235', debug: '1.235' },
		{ id: 'celestialLuck', value: 1.23956, total: '1.23', debug: '1.23' },
		{ id: 'infinityLuck', value: 1.23956, total: '1.23', debug: '1.23' },
		{ id: 'shinyChance', value: 1 / 12.36, total: '12.4', debug: '12.3' },
		{ id: 'mythicChance', value: 1 / 12.36, total: '12.4', debug: '12.3' },
		{ id: 'shinyMythic', value: 1 / 12.36, total: '12.4', debug: '12.4' },
		{ id: 'xlChance', value: 1 / 12.36, total: '12.4', debug: '12.4' },
		{ id: 'hatchSpeed', value: 123.12, total: '124%', debug: '124%' },
		{ id: 'eggsPerSecond', value: 2.345, total: '2.35', debug: '2.35' }
	])('formats $id in each view', ({ id, value, total, debug }) => {
		for (const [view, expected] of [
			['total', total],
			['debug', debug]
		] as [SummaryView, string][]) {
			expect(formatSummaryNumber(id, value, view, 'en')).toBe(expected);
		}
	});

	it('keeps eggs per second at two decimal places and respects the locale', () => {
		expect(formatSummaryNumber('eggsPerSecond', 2, 'total', 'en')).toBe('2.00');
		expect(formatSummaryNumber('eggsPerSecond', 2.1, 'debug', 'en')).toBe('2.10');
		expect(formatSummaryNumber('secretLuck', 1234.5, 'total', 'de')).toBe('1.234,5');
		expect(formatSummaryNumber('infinityLuck', 1.239, 'total', 'de')).toBe('1,23');
	});

	it('uses localized compact or scientific notation for very large values', () => {
		expect(formatSummaryNumber('luck', 999_999, 'total', 'en')).toBe('999,999%');
		expect(formatSummaryNumber('luck', 12_345_678, 'total', 'en')).toBe('12.3M%');
		expect(formatSummaryNumber('hatchSpeed', 12_345_678, 'total', 'en')).toBe('12.4M%');
		expect(formatSummaryNumber('secretLuck', 12_345_678, 'total', 'de')).toBe('12,3 Mio.');
		expect(formatSummaryNumber('xlChance', 1 / 12_345_678, 'debug', 'en')).toBe('12.3M');
		expect(formatSummaryNumber('eggsPerSecond', 1e100, 'total', 'en')).toBe('1E100');
	});
});
