import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../calc';
import { loadPetStats } from '../pet-stats';

const data = loadGameData();
const { pets: stats, rules } = loadPetStats();

describe('pet catalog', () => {
	it('contains every pet from the game data with unique ids', () => {
		expect(data.pets.length).toBeGreaterThanOrEqual(2214);
		expect(new Set(data.pets.map((p) => p.id)).size).toBe(data.pets.length);
	});

	it('tags exactly the Constants.IgnoredMythics pets', () => {
		const ignored = data.pets.filter((p) => p.tags.includes('ignored-mythics')).map((p) => p.name);
		expect(ignored.sort()).toEqual(
			[
				'D0GGY1337',
				'King Doggy',
				'Lord Shock',
				'Mech Robot',
				'Prophet',
				'Queen Kitty',
				'The Overlord'
			].sort()
		);
	});

	it('only marks legendary/secret pets as no-mythic', () => {
		for (const p of data.pets.filter((p) => p.tags.includes('no-mythic')))
			expect(['legendary', 'secret']).toContain(p.rarity);
	});
});

describe('pet stats', () => {
	it('has one finite stat record per catalog pet', () => {
		const ids = new Set(data.pets.map((p) => p.id));
		expect(stats).toHaveLength(data.pets.length);
		for (const s of stats) {
			expect(ids.has(s.id)).toBe(true);
			expect(s.stats.Bubbles).toBeGreaterThan(0);
			for (const v of Object.values(s.stats)) expect(Number.isFinite(v)).toBe(true);
		}
	});

	it('reads builder stats', () => {
		expect(stats.find((s) => s.id === 'king-doggy')!.stats).toEqual({
			Bubbles: 2750,
			Coins: 3300,
			Gems: 50
		});
	});

	it('links stat rules to real super enchants', () => {
		const ids = new Set(data.superEnchants.map((e) => e.id));
		for (const id of rules.teamBubbleSuperEnchants) expect(ids.has(id)).toBe(true);
	});
});
