import { describe, expect, it } from 'vitest';
import en from '../../../../messages/en.json';
import { loadGameData, RARITIES } from '../../calc';
import { label, messageKey, type LabelKind } from '../labels';

describe('labels', () => {
	it('converts data ids to message keys', () => {
		expect(messageKey('stat', 'secretLuck')).toBe('stat_secret_luck');
		expect(messageKey('category', 'event-board')).toBe('category_event_board');
		expect(messageKey('data_label', 'Season XP (stars)')).toBe('data_label_season_xp_stars');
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
			...(['void', 'celestial', 'infinity'] as const).map(
				(r) => ['rarity', r] as [LabelKind, string]
			),
			...[...new Set(data.sources.map((s) => s.category))].map(
				(c) => ['category', c] as [LabelKind, string]
			),
			...[
				...new Set(
					data.sources.flatMap((s) => [
						...(s.count ? [s.count.label] : []),
						...(s.noneLabel ? [s.noneLabel] : [])
					])
				)
			].map((label) => ['data_label', label] as [LabelKind, string])
		];
		const missing = ids.map(([k, id]) => messageKey(k, id)).filter((key) => !(key in en));
		expect(missing).toEqual([]);
		expect(
			ids
				.filter(([kind]) => kind === 'data_label')
				.map(([kind, id]) => label(kind, id))
				.toSorted()
		).toEqual(
			[
				'Shrine level',
				'1x',
				'Players hatching',
				'Pets with this enchant',
				'Fragments',
				'Friends in server',
				'Rift multiplier',
				'Season XP (stars)'
			].toSorted()
		);
	});
});
