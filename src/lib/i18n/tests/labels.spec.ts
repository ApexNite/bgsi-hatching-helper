import { describe, expect, it } from 'vitest';
import { label, messageKey } from '../labels';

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
});
