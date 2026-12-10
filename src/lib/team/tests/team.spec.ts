import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import petStatRules from '../../assets/data/pet-stat-rules.json';
import superEnchants from '../../assets/data/super-enchants.json';
import { fetchPlayer, resolveUserId, BgsiApiError } from '../bgsi-api';
import {
	TEAM_STATS,
	activeConstraints,
	baseStats,
	bestEnchants,
	enchantColor,
	enchantLabel,
	evaluateTeam,
	optimizeTeam,
	parseInventory,
	petStat,
	petTier,
	teamContext,
	variantMultiplier,
	withBestEnchants,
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

describe('pet levels', () => {
	it('assumes max level in the variant multiplier', () => {
		expect(variantMultiplier(pet('king-doggy'))).toBeCloseTo(1.35);
		const p = pet('king-doggy', { shiny: true, mythic: true, xl: true });
		expect(variantMultiplier(p)).toBeCloseTo((1 + 0.5 + 0.75 + 0.35) * 2.5);
	});
});

describe('enchant labels', () => {
	it('uses Roman numerals only for multi-level enchants', () => {
		expect(enchantLabel({ id: 'looter', level: 5 })).toBe('Looter V');
		expect(enchantLabel({ id: 'team-up', level: 4 })).toBe('Team Up IV');
		expect(enchantLabel({ id: 'magnetism', level: 1 })).toBe('Magnetism');
		expect(enchantLabel({ id: 'determination', level: 1 })).toBe('Determination');
		expect(enchantLabel({ id: 'super-bubble', level: 1 })).toBe('Bubble Machine');
	});
});

describe('enchant colors', () => {
	it('uses exact game colors for normal enchants and every known Super', () => {
		expect(enchantColor('determination')).toBe('rgb(255, 0, 0)');
		expect(enchantColor('bubbler')).toBe('rgb(255, 133, 212)');
		expect(enchantColor('looter')).toBe('rgb(255, 237, 37)');
		expect(enchantColor('team-up')).toBe('rgb(94, 255, 82)');
		for (const enchant of superEnchants) {
			expect(enchantColor(enchant.id), enchant.id).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
		}
	});

	it('matches every color authored in the game source', () => {
		const source = readFileSync(
			new URL('../../../../game-code/Shared/Data/Enchants.luau', import.meta.url),
			'utf8'
		);
		const colors = [
			...source.matchAll(
				/^\s+(?:\["([^"]+)"\]|(\w+)) = .*?:Color\(\(Color3\.fromRGB\((\d+), (\d+), (\d+)\)/gm
			)
		].map(([, quotedId, bareId, r, g, b]) => [quotedId ?? bareId, `rgb(${r}, ${g}, ${b})`]);
		expect(colors.length).toBeGreaterThan(0);
		expect(Object.fromEntries(colors)).toEqual(petStatRules.enchantColors);
	});

	it('inherits for unknown external ids without throwing', () => {
		for (const id of ['unknown-enchant', '__proto__', 'toString', '']) {
			expect(enchantColor(id)).toBeUndefined();
		}
		expect(enchantLabel({ id: 'unknown-enchant', level: 1 })).toBe('Unknown Enchant');
	});
});

describe('pet stats', () => {
	it('applies looter, bubbler and variants like PetUtil.GetStats', () => {
		const p = pet('king-doggy', {
			shiny: true,
			enchants: [
				{ id: 'looter', level: 5 },
				{ id: 'bubbler', level: 3 }
			]
		});
		const ctx = { teamMultiplier: 1, bubbleBoost: 0, bubbleSpeed: 0 };
		const v = 1.5 + 0.35;
		expect(petStat(p, 'Coins', ctx)).toBeCloseTo(3300 * 1.5 * v);
		expect(petStat(p, 'Gems', ctx)).toBeCloseTo(50 * v);
		expect(petStat(p, 'Bubbles', ctx)).toBe(Math.round(2750 * 1.25 * v));
		expect(petStat(p, 'Tickets', ctx)).toBeUndefined();
	});

	it('ranks Looter V above Magnetism for currencies', () => {
		const looter = pet('king-doggy', { enchants: [{ id: 'looter', level: 5 }] });
		const magnet = pet('king-doggy', { enchants: [{ id: 'magnetism', level: 1 }] });
		const ctx = { teamMultiplier: 1, bubbleBoost: 0, bubbleSpeed: 0 };
		expect(petStat(looter, 'Coins', ctx)!).toBeGreaterThan(petStat(magnet, 'Coins', ctx)!);
	});

	it('adds Team Up only to Team Up pets and Super bubble boosts to everyone', () => {
		const a = pet('king-doggy', { enchants: [{ id: 'team-up', level: 5 }] });
		const b = pet('king-doggy', { enchants: [{ id: 'determination', level: 1 }] });
		const c = pet('king-doggy');
		const s = pet('king-doggy', { super: true, enchants: [{ id: 'super-bubble-plus', level: 1 }] });
		const ctx = teamContext([a, b, c, s]);
		expect(ctx.teamMultiplier).toBeCloseTo(1 + 0.25 + 0.5);
		expect(ctx.bubbleBoost).toBeCloseTo(2.5);
		expect(petStat(a, 'Coins', ctx)).toBeCloseTo(3300 * 1.75 * 1.35);
		expect(petStat(c, 'Coins', ctx)).toBeCloseTo(3300 * 1.35);
		expect(petStat(c, 'Bubbles', ctx)).toBe(Math.round(2750 * 3.5 * 1.35));
		expect(petStat(a, 'Bubbles', ctx)).toBe(Math.round(2750 * (1.75 + 2.5) * 1.35));
	});

	it('counts a stacked Team Up pet once', () => {
		const a = pet('king-doggy', { amount: 2, enchants: [{ id: 'team-up', level: 5 }] });
		expect(teamContext([a, a]).teamMultiplier).toBeCloseTo(1.25);
	});

	it('totals currencies as 1 + Σ(v − 1) and bubbles as Σ v', () => {
		const team = [pet('king-doggy'), pet('king-doggy')];
		expect(evaluateTeam(team, 'Coins').total).toBeCloseTo(1 + 2 * (3300 * 1.35 - 1));
		expect(evaluateTeam(team, 'Bubbles').total).toBe(2 * Math.round(2750 * 1.35));
		expect(evaluateTeam(team, 'Bubbles').bubblesPerSecond).toBe(4 * Math.round(2750 * 1.35));
		expect(evaluateTeam(team, 'Coins').bubblesPerSecond).toBeNull();
	});

	it('scales bubbles per second, not per blow, by Faster Bubbling Supers', () => {
		const fast = pet('king-doggy', {
			super: true,
			enchants: [{ id: 'super-bubble-speed-plus', level: 1 }]
		});
		const team = [fast, pet('king-doggy')];
		const result = evaluateTeam(team, 'Bubbles');
		expect(result.context.bubbleSpeed).toBeCloseTo(0.2);
		expect(result.total).toBe(2 * Math.round(2750 * 1.35));
		expect(result.values).toEqual([Math.round(2750 * 1.35), Math.round(2750 * 1.35)]);
		expect(result.bubblesPerSecond).toBeCloseTo((result.total * 1.2) / 0.5);
		expect(result.values.reduce((a, b) => a + b, 0)).toBeCloseTo(result.total);
		expect(evaluateTeam(team, 'Coins').total).toBeCloseTo(1 + 2 * (3300 * 1.35 - 1));
	});

	it('adds multiple speed boosts and handles an empty bubble team', () => {
		const team = [
			pet('king-doggy', {
				super: true,
				enchants: [{ id: 'super-bubble-speed', level: 1 }]
			}),
			pet('king-doggy', {
				super: true,
				enchants: [{ id: 'super-bubble-speed-plus', level: 1 }]
			})
		];
		const result = evaluateTeam(team, 'Bubbles');
		expect(result.context.bubbleSpeed).toBeCloseTo(0.3);
		expect(result.bubblesPerSecond).toBeCloseTo((result.total * 1.3) / 0.5);
		expect(evaluateTeam([], 'Bubbles')).toMatchObject({ total: 0, bubblesPerSecond: 0 });
	});

	it('evaluates bubble totals independently of Team Up pet order', () => {
		const team = [
			pet('the-overlord', { enchants: [{ id: 'determination', level: 1 }] }),
			pet('king-doggy', { super: true, xl: true, enchants: [{ id: 'team-up', level: 1 }] }),
			pet('the-overlord', {
				shiny: true,
				xl: true,
				enchants: [
					{ id: 'determination', level: 1 },
					{ id: 'bubbler', level: 5 }
				]
			}),
			pet('emerald-golem', { super: true, enchants: [{ id: 'team-up', level: 1 }] })
		];
		expect(evaluateTeam(team, 'Bubbles').total).toBe(
			evaluateTeam([...team].reverse(), 'Bubbles').total
		);
	});
});

describe('best enchants', () => {
	const ids = (list: { id: string; level: number }[]) => list.map((e) => `${e.id}:${e.level}`);

	it('follows slot, rarity and Super rules', () => {
		const base = { petId: 'king-doggy', enchants: [], super: false };
		const shinySecret = { ...base, rarity: 'secret', shiny: true } as const;
		expect(ids(bestEnchants(shinySecret, 'Coins'))).toEqual(['determination:1', 'looter:5']);
		expect(ids(bestEnchants(shinySecret, 'Bubbles'))).toEqual(['determination:1', 'bubbler:5']);
		expect(ids(bestEnchants(shinySecret, 'Gems'))).toEqual(['determination:1', 'magnetism:1']);
		const legendary = { ...base, rarity: 'legendary', shiny: true } as const;
		expect(petTier('king-doggy')).toBe(1);
		expect(ids(bestEnchants(legendary, 'Coins'))).toEqual(['team-up:5', 'looter:5']);
		expect(ids(bestEnchants(legendary, 'Gems'))).toEqual(['team-up:5']);
		expect(ids(bestEnchants({ ...legendary, shiny: false }, 'Coins', false))).toEqual(['looter:5']);
		expect(petTier('nullvoid')).toBe(3);
		const tier3 = { ...legendary, petId: 'nullvoid' };
		expect(ids(bestEnchants(tier3, 'Gems'))).toEqual(['team-up:5', 'magnetism:1']);
	});

	it('keeps the Super Enchants a Super already has', () => {
		const superPet = { petId: 'king-doggy', rarity: 'secret', shiny: true, super: true } as const;
		const machine = [{ id: 'super-bubble', level: 1 }];
		expect(bestEnchants({ ...superPet, enchants: machine }, 'Bubbles')).toEqual(machine);
		expect(bestEnchants({ ...superPet, enchants: [] }, 'Bubbles')).toEqual([]);
	});

	it('splits stacks into separately enchanted copies', () => {
		const stack = pet('king-doggy', { rarity: 'legendary', amount: 5 });
		const copies = withBestEnchants([stack], 'Coins', 3);
		expect(copies.map((p) => p.key)).toEqual([stack.key, `${stack.key}#1`, `${stack.key}#2`]);
		expect(teamContext(copies).teamMultiplier).toBeCloseTo(1 + 3 * 0.25);
	});

	it('ignores existing enchants and uses Looter when Team Up cannot pay off', () => {
		const solo = pet('king-doggy', {
			rarity: 'legendary',
			enchants: [{ id: 'magnetism', level: 1 }]
		});
		expect(ids(optimizeTeam([solo], 'Coins', 1).pets[0].enchants)).toEqual(['looter:5']);
		const trio = [
			solo,
			pet('king-doggy', { rarity: 'legendary' }),
			pet('emerald-golem', { rarity: 'epic' })
		];
		const team = optimizeTeam(trio, 'Coins', 3);
		expect(team.pets.flatMap((p) => ids(p.enchants))).toEqual([
			'team-up:5',
			'team-up:5',
			'team-up:5'
		]);
	});
});

function bruteForce(
	inventory: TeamPet[],
	stat: TeamStat,
	size: number,
	locked: string[] = [],
	ignored: string[] = []
) {
	const copies = withBestEnchants(inventory, stat, size)
		.map((p) => [p, { ...p, enchants: bestEnchants(p, stat, false) }])
		.filter(([p]) => !ignored.includes(p.key));
	const score = (team: TeamPet[]) => {
		const result = evaluateTeam(team, stat);
		return result.bubblesPerSecond ?? result.total;
	};
	let best = -Infinity;
	const walk = (start: number, team: TeamPet[]) => {
		if (
			team.filter((p) => p.super).length <= 3 &&
			locked.every((key) => team.some((p) => p.key === key))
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

describe('optimizer', () => {
	it('keeps equal-value pets in the same order when copies are locked or unlocked', () => {
		const stack = pet('king-doggy', { key: 'z', amount: 2 });
		const other = pet('king-doggy', { key: 'a' });
		const inventory = [stack, other];
		const initial = optimizeTeam(inventory, 'Coins', 3);
		const keys = initial.pets.map((p) => p.key);
		expect(keys).toEqual(['a', 'z', 'z#1']);
		for (const locked of [['z#1'], ['z#1', 'a'], ['z', 'z#1']]) {
			const result = optimizeTeam(inventory, 'Coins', 3, { locked, ignored: [] });
			expect(result.pets.map((p) => p.key)).toEqual(keys);
			expect(result.values).toEqual(initial.values);
			expect(result.total).toBeCloseTo(initial.total);
		}
	});

	it('counts locked supers towards the limit', () => {
		const supers = Array.from({ length: 4 }, () => pet('king-doggy', { super: true }));
		const result = optimizeTeam(supers, 'Coins', 4, {
			locked: [supers[0].key],
			ignored: []
		});
		expect(result.pets.map((p) => p.key)).toContain(supers[0].key);
		expect(result.pets.filter((p) => p.super)).toHaveLength(3);
	});

	it('optimizes locked Team Up and super boosts with the rest of the team', () => {
		const inventory = [
			pet('emerald-golem', { rarity: 'legendary' }),
			pet('king-doggy', { rarity: 'legendary' }),
			pet('king-doggy', { shiny: true }),
			pet('the-overlord', { super: true, enchants: [{ id: 'super-bubble-plus', level: 1 }] }),
			pet('king-doggy', { super: true, enchants: [{ id: 'super-bubble-speed-plus', level: 1 }] })
		];
		for (const stat of ['Coins', 'Gems', 'Bubbles'] as const) {
			for (const locked of [[inventory[0].key], [inventory[0].key, inventory[3].key]]) {
				const result = optimizeTeam(inventory, stat, 3, { locked, ignored: [] });
				expect(result.bubblesPerSecond ?? result.total).toBeCloseTo(
					bruteForce(inventory, stat, 3, locked),
					5
				);
			}
		}
	});

	it('validates persisted locks against inventory and enforces cross-currency exclusivity', () => {
		const stack = pet('king-doggy', { amount: 2 });
		const supers = Array.from({ length: 4 }, () => pet('king-doggy', { super: true }));
		const empty = () => ({ locked: [] as string[], ignored: [] as string[] });
		const constraints = Object.fromEntries(TEAM_STATS.map((s) => [s, empty()])) as Record<
			TeamStat,
			ReturnType<typeof empty>
		>;
		constraints.Bubbles.locked = [
			'missing',
			`${stack.key}#01`,
			stack.key,
			...supers.map((p) => p.key)
		];
		constraints.Coins.locked = [stack.key, `${stack.key}#1`];
		const active = activeConstraints([stack, ...supers], constraints, 99);
		expect(active.Bubbles.locked).toEqual([stack.key, ...supers.slice(0, 3).map((p) => p.key)]);
		expect(active.Coins.locked).toEqual([`${stack.key}#1`]);
		expect(activeConstraints([stack, ...supers], constraints, 1).Bubbles.locked).toEqual([
			stack.key
		]);
	});

	it('locks and ignores exact copies from a stack without reusing their identities', () => {
		const stack = pet('king-doggy', { amount: 3 });
		const excludedCopy = `${stack.key}#2`;
		const result = optimizeTeam([stack], 'Coins', 2, {
			locked: [excludedCopy],
			ignored: [stack.key, excludedCopy]
		});

		expect(result.pets.map((p) => p.key).sort()).toEqual([`${stack.key}#1`, excludedCopy].sort());
		expect(new Set(result.pets.map((p) => p.key)).size).toBe(result.pets.length);
	});

	it('applies locks and ignores only to the currency they belong to', () => {
		const regular = pet('king-doggy');
		const shiny = pet('king-doggy', { shiny: true });
		const pool = [regular, shiny];

		expect(optimizeTeam(pool, 'Coins', 1, { locked: [regular.key], ignored: [] }).pets[0].key).toBe(
			regular.key
		);
		expect(optimizeTeam(pool, 'Gems', 1, { locked: [], ignored: [shiny.key] }).pets[0].key).toBe(
			regular.key
		);
		expect(optimizeTeam(pool, 'Gems', 1).pets[0].key).toBe(shiny.key);
	});

	it('prunes huge stacks without losing strong pets or weaker Team Up support', () => {
		const weak = Array.from({ length: 4000 }, () =>
			pet('emerald-golem', { rarity: 'epic', amount: 30_000 })
		);
		const strong = [
			pet('king-doggy', { shiny: true, mythic: true, xl: true, amount: 2 }),
			pet('king-doggy', {
				super: true,
				amount: 10,
				enchants: [
					{ id: 'super-bubble-plus', level: 1 },
					{ id: 'super-bubble-speed-plus', level: 1 }
				]
			})
		];
		const inventory = [...weak, ...strong];
		const equivalent = [{ ...weak[0], amount: 120_000_000 }, ...strong];
		const start = performance.now();
		for (const stat of TEAM_STATS) {
			const result = optimizeTeam(inventory, stat, 15);
			const reference = optimizeTeam(equivalent, stat, 15);
			expect(result.total).toBe(reference.total);
			expect(result.bubblesPerSecond).toBe(reference.bubblesPerSecond);
			expect(result.pets).toHaveLength(reference.pets.length);
			expect(new Set(result.pets.map((p) => p.key)).size).toBe(result.pets.length);
			expect(result.pets.filter((p) => p.super).length).toBeLessThanOrEqual(3);
		}
		expect(performance.now() - start).toBeLessThan(500);
	});

	it('prefers a faster bubble team even when it blows fewer bubbles each time', () => {
		const regular = pet('king-doggy', { rarity: 'legendary' });
		const faster = pet('king-doggy', {
			super: true,
			shiny: true,
			enchants: [{ id: 'super-bubble-speed-plus', level: 1 }]
		});
		const perBlow = optimizeTeam([regular], 'Bubbles', 1);
		const result = optimizeTeam([regular, faster], 'Bubbles', 1);
		expect(result.pets.map((p) => p.key)).toEqual([faster.key]);
		expect(result.total).toBeLessThan(perBlow.total);
		expect(result.bubblesPerSecond).toBeGreaterThan(perBlow.bubblesPerSecond!);
	});

	const ids = [
		'king-doggy',
		'the-overlord',
		'giant-chocolate-chicken',
		'emerald-golem',
		'gamer-boi'
	];

	const superPool: string[][] = [
		[],
		['super-bubble'],
		['super-bubble-plus'],
		['super-bubble-speed'],
		['super-bubble-speed-plus'],
		['super-bubble', 'super-bubble-speed-plus'],
		['team-up'],
		['looter']
	];

	it('matches brute force over best-enchanted copies', () => {
		let seed = 7;
		const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let round = 0; round < 60; round++) {
			const inv: TeamPet[] = [];
			const count = 4 + Math.floor(rand() * 3);
			for (let i = 0; i < count; i++) {
				const isSuper = rand() < 0.35;
				const machine = Math.floor(rand() * superPool.length);
				inv.push(
					pet(ids[Math.floor(rand() * ids.length)], {
						rarity: rand() < 0.5 ? 'secret' : 'legendary',
						shiny: rand() < 0.4,
						xl: rand() < 0.3,
						amount: rand() < 0.2 ? 2 : 1,
						super: isSuper,
						enchants: isSuper ? superPool[machine].map((id) => ({ id, level: 1 })) : []
					})
				);
			}
			for (const stat of ['Coins', 'Bubbles', 'Gems', 'Tickets'] as const) {
				const size = 1 + Math.floor(rand() * 4);
				const result = optimizeTeam(inv, stat, size);
				expect(result.pets.length).toBeLessThanOrEqual(size);
				expect(result.pets.filter((p) => p.super).length).toBeLessThanOrEqual(3);
				expect(result.bubblesPerSecond ?? result.total).toBeCloseTo(bruteForce(inv, stat, size), 0);
			}
		}
	});

	it('matches exhaustive constrained teams, including enchant choices and super effects', () => {
		let seed = 41;
		const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let round = 0; round < 1000; round++) {
			const inv = Array.from({ length: 6 }, () => {
				const superPet = rand() < 0.4;
				return pet(ids[Math.floor(rand() * ids.length)], {
					rarity: rand() < 0.5 ? 'secret' : 'legendary',
					shiny: rand() < 0.5,
					xl: rand() < 0.3,
					super: superPet,
					enchants: superPet
						? superPool[Math.floor(rand() * superPool.length)].map((id) => ({ id, level: 1 }))
						: []
				});
			});
			const locked = [
				inv[0].key,
				...(rand() < 0.5 ? [inv[1].key] : []),
				...(rand() < 0.25 ? [inv[2].key] : [])
			];
			const ignored = rand() < 0.5 ? [inv[5].key] : [];
			for (const stat of ['Coins', 'Bubbles', 'Gems', 'Tickets'] as const) {
				const result = optimizeTeam(inv, stat, 4, { locked, ignored });
				expect(result.pets.map((p) => p.key)).toEqual(expect.arrayContaining(locked));
				expect(result.bubblesPerSecond ?? result.total, `round ${round}, ${stat}`).toBeCloseTo(
					bruteForce(inv, stat, 4, locked, ignored),
					5
				);
			}
		}
	});

	it('skips pets without the stat', () => {
		const result = optimizeTeam([pet('king-doggy'), pet('king-doggy')], 'Tickets', 5);
		expect(result.pets).toHaveLength(0);
		expect(result.total).toBe(1);
	});
});

describe('inventory parsing', () => {
	it('maps game names and the largest team', () => {
		const parsed = parseInventory('42', {
			Pets: [
				{
					Id: 'a',
					Name: 'King Doggy',
					XP: 1_000_000,
					Shiny: true,
					Enchants: [{ Id: 'looter', Level: 5 }]
				},
				{ Id: 'b', Name: 'Not A Pet', Amount: 3 }
			],
			Teams: [{ Pets: ['a', 'gone'] }, { Pets: [] }]
		});
		expect(parsed.pets).toHaveLength(1);
		expect(parsed.pets[0]).toMatchObject({ petId: 'king-doggy', shiny: true });
		expect(parsed.largestTeam).toBe(2);
		expect(parsed.unknownNames).toEqual(['Not A Pet']);
		expect(baseStats('king-doggy').Coins).toBe(3300);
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

	it('uses numeric input as an id and reports missing players', async () => {
		const fetcher = (async () => json({ error: {} }, 404)) as unknown as typeof fetch;
		await expect(resolveUserId(' 123 ', { fetch: fetcher })).resolves.toBe(123);
		await expect(fetchPlayer('123', { fetch: fetcher })).rejects.toBeInstanceOf(BgsiApiError);
		const empty = (async () => json({ items: [] })) as unknown as typeof fetch;
		await expect(resolveUserId('nobody', { fetch: empty })).rejects.toMatchObject({
			code: 'not-found'
		});
	});
});
