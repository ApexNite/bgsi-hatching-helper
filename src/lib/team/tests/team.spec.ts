import { describe, expect, it } from 'vitest';
import petStatRules from '../../assets/data/pet-stat-rules.json';
import superEnchants from '../../assets/data/super-enchants.json';
import { loadGameData } from '../../calc';
import { loadPetStats } from '../pet-stats';
import { fetchPlayer, resolveUserId, BgsiApiError } from '../bgsi-api';
import {
	TEAM_STATS,
	DEFAULT_SUPER_EQUIPS,
	activeConstraints,
	baseStats,
	enchantColor,
	evaluateTeam,
	findPetByName,
	optimizeTeam,
	parseInventory,
	petStat,
	removeTeamConstraintKey,
	sanitizeTeamConstraints,
	teamContext,
	teamUpBonus,
	variantMultiplier,
	withBestEnchants,
	bestEnchants,
	type TeamPet,
	type TeamStat
} from '../team';

let seq = 0;
function pet(petId: string, extra: Partial<TeamPet> = {}): TeamPet {
	const uid = `u${seq++}`;
	return {
		key: `acc:${uid}`,
		uid,
		account: 'acc',
		petId,
		name: petId,
		rarity: 'secret',
		amount: 1,
		shiny: false,
		mythic: false,
		xl: false,
		super: false,
		enchants: [],
		...extra
	};
}

const petIds = loadPetStats()
	.pets.filter((entry) => entry.stats.Coins !== undefined && entry.stats.Bubbles !== undefined)
	.slice(0, 5)
	.map((entry) => entry.id);

function bruteForce(
	inventory: TeamPet[],
	stat: TeamStat,
	size: number,
	locked: string[] = [],
	ignored: string[] = []
) {
	const copies = withBestEnchants(inventory, stat, size)
		.map((entry) => [entry, { ...entry, enchants: bestEnchants(entry, stat, false) }])
		.filter(([entry]) => !ignored.includes(entry.key));
	const score = (team: TeamPet[]) => {
		const result = evaluateTeam(team, stat);
		return result.bubblesPerSecond ?? result.total;
	};
	let best = -Infinity;
	const walk = (start: number, team: TeamPet[]) => {
		if (
			team.filter((entry) => entry.super).length <= DEFAULT_SUPER_EQUIPS &&
			locked.every((key) => team.some((entry) => entry.key === key))
		)
			best = Math.max(best, score(team));
		if (team.length === size) return;
		for (let i = start; i < copies.length; i++) {
			for (const option of copies[i]) walk(i + 1, [...team, option]);
		}
	};
	walk(0, []);
	return best;
}

describe('team calculations', () => {
	it('uses the configured Team Up bonus once per pet identity', () => {
		const [enchantId, levels] = Object.entries(petStatRules.enchants.teamUp)[0];
		const teamUp = pet(petIds[0], {
			enchants: [{ id: enchantId, level: levels.length }]
		});
		const bonus = teamUpBonus(teamUp)!;
		expect(teamContext([teamUp, teamUp]).teamMultiplier).toBeCloseTo(1 + bonus);
	});

	it('applies configured enchant and variant multipliers to pet stats', () => {
		const level = petStatRules.enchantMaxLevels.looter;
		const entry = pet(petIds[0], {
			shiny: true,
			enchants: [{ id: 'looter', level }]
		});
		const context = { teamMultiplier: 1, bubbleBoost: 0, bubbleSpeed: 0 };
		const looter = petStatRules.enchants.looter[level - 1] / 100;
		expect(petStat(entry, 'Coins', context)).toBeCloseTo(
			baseStats(entry.petId).Coins! * (1 + looter) * variantMultiplier(entry)
		);
	});

	it('totals currency deltas and rounded bubbles, then derives bubbles per second', () => {
		const team = [pet(petIds[0]), pet(petIds[1])];
		const coins = evaluateTeam(team, 'Coins');
		const bubbles = evaluateTeam(team, 'Bubbles');
		expect(coins.total).toBeCloseTo(1 + coins.values.reduce((sum, value) => sum + value - 1, 0));
		expect(bubbles.total).toBe(bubbles.values.reduce((sum, value) => sum + value, 0));
		expect(bubbles.bubblesPerSecond).toBeCloseTo(
			(bubbles.total * (1 + bubbles.context.bubbleSpeed)) / petStatRules.bubbleBlowInterval
		);
		expect(coins.bubblesPerSecond).toBeNull();
	});

	it('returns no configured color for unknown or prototype-like enchant ids', () => {
		for (const id of ['unknown-enchant', '__proto__', 'toString', '']) {
			expect(enchantColor(id)).toBeUndefined();
		}
	});
});

describe('optimizer', () => {
	it('matches exhaustive constrained teams across stats and enchant combinations', () => {
		const superPool = [[], ...superEnchants.map((enchant) => [enchant.id])];
		let seed = 41;
		const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let round = 0; round < 80; round++) {
			const inventory = Array.from({ length: 6 }, () => {
				const isSuper = rand() < 0.4;
				return pet(petIds[Math.floor(rand() * petIds.length)], {
					rarity: rand() < 0.5 ? 'secret' : 'legendary',
					shiny: rand() < 0.5,
					xl: rand() < 0.3,
					super: isSuper,
					enchants: isSuper
						? superPool[Math.floor(rand() * superPool.length)].map((id) => ({ id, level: 1 }))
						: []
				});
			});
			const locked = [
				inventory[0].key,
				...(rand() < 0.5 ? [inventory[1].key] : []),
				...(rand() < 0.25 ? [inventory[2].key] : [])
			];
			const ignored = rand() < 0.5 ? [inventory[5].key] : [];
			for (const stat of TEAM_STATS) {
				const result = optimizeTeam(inventory, stat, 4, { locked, ignored });
				expect(result.pets.map((entry) => entry.key)).toEqual(expect.arrayContaining(locked));
				expect(result.bubblesPerSecond ?? result.total).toBeCloseTo(
					bruteForce(inventory, stat, 4, locked, ignored),
					5
				);
			}
		}
	});

	it('sanitizes persisted constraints and removes a key across all lock categories', () => {
		const saved = {
			Bubbles: { locked: ['pet:1', 'pet:1', 'other'], ignored: ['ignored', 'pet:1', 42] },
			Coins: { locked: ['pet:1', 'pet:2'], ignored: ['pet:2'] }
		};
		const constraints = sanitizeTeamConstraints(saved);
		expect(constraints.Bubbles.locked).toEqual(['pet:1', 'other']);
		expect(constraints.Bubbles.ignored).toEqual(['ignored']);
		expect(constraints.Coins.locked).toEqual(['pet:2']);
		expect(constraints.Coins.ignored).toEqual([]);

		removeTeamConstraintKey(constraints, 'pet:2');
		expect(constraints.Coins.locked).toEqual([]);
	});

	it('migrates legacy Ice Shards constraints without overriding Ice Crystal constraints', () => {
		const legacy = { locked: ['ice:1'], ignored: ['ice:2'] };
		expect(sanitizeTeamConstraints({ Iceshards: legacy }).IceCrystal).toEqual(legacy);
		const current = { locked: ['ice:3'], ignored: [] };
		expect(sanitizeTeamConstraints({ Iceshards: legacy, IceCrystal: current }).IceCrystal).toEqual(
			current
		);
	});

	it('resolves persisted locks to valid copies and prevents cross-stat reuse', () => {
		const stack = pet(petIds[0], { amount: 2 });
		const superPets = Array.from({ length: DEFAULT_SUPER_EQUIPS + 1 }, () =>
			pet(petIds[1], { super: true })
		);
		const empty = () => ({ locked: [] as string[], ignored: [] as string[] });
		const constraints = Object.fromEntries(TEAM_STATS.map((stat) => [stat, empty()])) as Record<
			TeamStat,
			ReturnType<typeof empty>
		>;
		constraints.Bubbles.locked = [
			'missing',
			`${stack.key}#01`,
			stack.key,
			...superPets.map((entry) => entry.key)
		];
		constraints.Coins.locked = [stack.key, `${stack.key}#1`];
		const active = activeConstraints([stack, ...superPets], constraints, 99);
		expect(active.Bubbles.locked).toEqual([
			stack.key,
			...superPets.slice(0, DEFAULT_SUPER_EQUIPS).map((entry) => entry.key)
		]);
		expect(active.Coins.locked).toEqual([`${stack.key}#1`]);
		expect(activeConstraints([stack, ...superPets], constraints, 99, 0).Bubbles.locked).toEqual([
			stack.key
		]);
	});

	it('locks and ignores exact stack copies without duplicating their identities', () => {
		const stack = pet(petIds[0], { amount: 3 });
		const excludedCopy = `${stack.key}#2`;
		const result = optimizeTeam([stack], 'Coins', 2, {
			locked: [excludedCopy],
			ignored: [stack.key, excludedCopy]
		});
		expect(result.pets.map((entry) => entry.key).sort()).toEqual(
			[`${stack.key}#1`, excludedCopy].sort()
		);
		expect(new Set(result.pets.map((entry) => entry.key)).size).toBe(result.pets.length);
	});
});

describe('inventory parsing', () => {
	it('maps catalog names and reports unknown names without losing team size', () => {
		const firstPet = loadGameData().pets[0];
		const parsed = parseInventory('42', {
			Pets: [
				{
					Id: 'known',
					Name: firstPet.name,
					XP: 1_000_000,
					Shiny: true,
					Enchants: [{ Id: 'looter', Level: 5 }]
				},
				{ Id: 'unknown', Name: 'Not A Catalog Pet', Amount: 3 }
			],
			Teams: [{ Pets: ['known', 'gone'] }, { Pets: [] }]
		});
		expect(parsed.pets).toHaveLength(1);
		expect(parsed.pets[0]).toMatchObject({ petId: firstPet.id, shiny: true });
		expect(parsed.largestTeam).toBe(2);
		expect(parsed.unknownNames).toEqual(['Not A Catalog Pet']);
		expect(findPetByName(firstPet.name)?.id).toBe(firstPet.id);
	});
});

describe('bgsi api', () => {
	const json = (body: unknown, status = 200) =>
		new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

	it('resolves usernames through search and fetches the player', async () => {
		const urls: string[] = [];
		const fetcher = (async (url: string) => {
			urls.push(url);
			if (url.includes('?q=')) return json({ items: [{ user_id: 5, username: 'Alt' }] });
			return json({ profile: { user_id: 5, username: 'Alt' }, inventory: null });
		}) as typeof fetch;
		const player = await fetchPlayer('alt', { base: 'https://proxy.test/', fetch: fetcher });
		expect(player.profile.user_id).toBe(5);
		expect(urls).toEqual([
			'https://proxy.test/players?q=alt&include_pet_counts=false',
			'https://proxy.test/players/5'
		]);
	});

	it('accepts numeric ids and reports missing players', async () => {
		const fetcher = (async () => json({ error: {} }, 404)) as unknown as typeof fetch;
		await expect(resolveUserId(' 123 ', { fetch: fetcher })).resolves.toBe(123);
		await expect(fetchPlayer('123', { fetch: fetcher })).rejects.toBeInstanceOf(BgsiApiError);
		const empty = (async () => json({ items: [] })) as unknown as typeof fetch;
		await expect(resolveUserId('nobody', { fetch: empty })).rejects.toMatchObject({
			code: 'not-found'
		});
	});
});
