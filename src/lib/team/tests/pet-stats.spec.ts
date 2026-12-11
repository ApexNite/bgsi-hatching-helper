import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../calc';
import { loadPetStats } from '../pet-stats';

const data = loadGameData();
const { pets: stats, rules } = loadPetStats();

describe('pet stats', () => {
	it('has unique, finite stat records for catalog pets', () => {
		const ids = new Set(data.pets.map((p) => p.id));
		expect(stats).toHaveLength(data.pets.length);
		expect(new Set(stats.map((s) => s.id)).size).toBe(stats.length);
		for (const s of stats) {
			expect(ids.has(s.id)).toBe(true);
			expect(s.stats.Bubbles).toBeGreaterThan(0);
			for (const v of Object.values(s.stats)) expect(Number.isFinite(v)).toBe(true);
		}
	});

	it('links stat rules to real super enchants', () => {
		const ids = new Set(data.superEnchants.map((e) => e.id));
		for (const id of rules.teamBubbleSuperEnchants) expect(ids.has(id)).toBe(true);
	});
});
