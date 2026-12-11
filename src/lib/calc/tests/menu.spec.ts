import { describe, expect, it } from 'vitest';
import {
	calculateMenuDisplay,
	createEngine,
	formatMenuValue,
	loadGameData,
	menuInputToStat
} from '../index';

describe('debug menu display', () => {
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
