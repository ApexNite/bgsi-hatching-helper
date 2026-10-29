import { describe, expect, it } from 'vitest';
import en from '../../../../messages/en.json';
import { loadGameData, RARITIES } from '../../calc';
import { label, messageKey, type LabelKind } from '../labels';

describe('labels', () => {
	it('converts data ids to message keys', () => {
		expect(messageKey('stat', 'secretLuck')).toBe('stat_secret_luck');
		expect(messageKey('category', 'event-board')).toBe('category_event_board');
	});

	it('falls back to the data name without a message', () => {
		expect(label('stat', 'luck')).toBe('Luck');
		expect(label('variant', 'nope', 'Nope')).toBe('Nope');
	});

	it('has base-locale messages for all calculator vocabulary', () => {
		const data = loadGameData();
		const ids: [LabelKind, string][] = [
			...data.stats.map((s) => ['stat', s.id] as [LabelKind, string]),
			...data.variants.map((v) => ['variant', v.id] as [LabelKind, string]),
			...RARITIES.map((r) => ['rarity', r] as [LabelKind, string]),
			...[...new Set(data.sources.map((s) => s.category))].map(
				(c) => ['category', c] as [LabelKind, string]
			)
		];
		const missing = ids.map(([k, id]) => messageKey(k, id)).filter((key) => !(key in en));
		expect(missing).toEqual([]);
	});
});
