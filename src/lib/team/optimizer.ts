import type { Rarity } from '../calc/types';
import {
	TEAM_STATS,
	DEFAULT_SUPER_EQUIPS,
	baseStats,
	bestEnchants,
	bestTeamUp,
	evaluateTeam,
	statEnchantBonus,
	superBubbleBoost,
	superBubbleSpeed,
	teamUpBonus,
	variantMultiplier,
	type TeamConstraints,
	type TeamPet,
	type TeamResult,
	type TeamStat
} from './evaluation';

export function emptyTeamConstraints(): Record<TeamStat, TeamConstraints> {
	const result = {} as Record<TeamStat, TeamConstraints>;
	for (const stat of TEAM_STATS) result[stat] = { locked: [], ignored: [] };
	return result;
}

export function sanitizeTeamConstraints(saved: unknown): Record<TeamStat, TeamConstraints> {
	const result = emptyTeamConstraints();
	if (!saved || typeof saved !== 'object') return result;
	const claimed = new Set<string>();
	for (const stat of TEAM_STATS) {
		const entries = saved as Record<string, unknown>;
		const value =
			stat === 'IceCrystal' && !Object.hasOwn(entries, stat) ? entries.Iceshards : entries[stat];
		if (!value || typeof value !== 'object') continue;
		const { locked, ignored } = value as Record<string, unknown>;
		const lockedKeys: string[] = [];
		if (Array.isArray(locked)) {
			for (const key of locked) {
				if (typeof key !== 'string' || claimed.has(key)) continue;
				claimed.add(key);
				lockedKeys.push(key);
			}
		}
		const lockedSet = new Set(lockedKeys);
		const ignoredKeys = Array.isArray(ignored)
			? [
					...new Set(
						ignored.filter((key): key is string => typeof key === 'string' && !lockedSet.has(key))
					)
				]
			: [];
		result[stat] = { locked: lockedKeys, ignored: ignoredKeys };
	}
	return result;
}

export function removeTeamConstraintKey(
	constraints: Record<TeamStat, TeamConstraints>,
	key: string,
	options: { locked?: boolean; ignored?: boolean } = {}
): void {
	const removeLocked = options.locked !== false;
	const removeIgnored = options.ignored === true;
	for (const stat of TEAM_STATS) {
		if (removeLocked)
			constraints[stat] = {
				...constraints[stat],
				locked: constraints[stat].locked.filter((id) => id !== key)
			};
		if (removeIgnored)
			constraints[stat] = {
				...constraints[stat],
				ignored: constraints[stat].ignored.filter((id) => id !== key)
			};
	}
}

export function activeConstraints(
	inventory: readonly TeamPet[],
	constraints: Record<TeamStat, TeamConstraints>,
	maxLocks: number,
	maxSupers = DEFAULT_SUPER_EQUIPS
): Record<TeamStat, TeamConstraints> {
	const byKey = new Map(inventory.map((pet) => [pet.key, pet]));
	const find = (key: string) => findPetCopy(byKey, key)?.pet;
	const used = new Set<string>();
	const active = {} as Record<TeamStat, TeamConstraints>;
	for (const stat of TEAM_STATS) {
		const locked: string[] = [];
		let supers = 0;
		for (const key of constraints[stat].locked) {
			const pet = find(key);
			if (!pet || used.has(key) || locked.length >= maxLocks) continue;
			if (pet.super && supers >= maxSupers) continue;
			locked.push(key);
			used.add(key);
			if (pet.super) supers++;
		}
		active[stat] = {
			locked,
			ignored: [...new Set(constraints[stat].ignored.filter((key) => !!find(key)))].filter(
				(key) => !locked.includes(key)
			)
		};
	}
	return active;
}

interface Candidate {
	pet: TeamPet;
	a: number;
	has: boolean;
	l: number;
}

function candidate(pet: TeamPet, stat: TeamStat): Candidate {
	const base = baseStats(pet.petId)[stat];
	return {
		pet,
		a: base === undefined ? 0 : base * variantMultiplier(pet),
		has: base !== undefined,
		l: statEnchantBonus(pet, stat)
	};
}

const byA = (x: Candidate, y: Candidate) => y.a - x.a;

function takeCopies(sorted: Candidate[], limit: number): Candidate[] {
	const picked: Candidate[] = [];
	for (const c of sorted) {
		const copies = Math.min(c.pet.amount, limit - picked.length);
		for (let i = 0; i < copies; i++) {
			picked.push({
				...c,
				pet: {
					...c.pet,
					key: i === 0 ? c.pet.key : `${c.pet.key}#${i}`,
					amount: 1
				}
			});
		}
		if (picked.length === limit) break;
	}
	return picked;
}

function groupCandidates(list: Candidate[], limit: number): Candidate[][] {
	const groups = new Map<string, Candidate[]>();
	for (const c of list) {
		const key = `${c.has}|${c.l}`;
		const group = groups.get(key);
		if (group) group.push(c);
		else groups.set(key, [c]);
	}
	return [...groups.values()].map((g) => takeCopies(g.sort(byA), limit));
}

function takeTop(groups: Candidate[][], k: number, value: (c: Candidate) => number) {
	const heads = groups.map(() => 0);
	const picked: Candidate[] = [];
	let sum = 0;
	for (let i = 0; i < k; i++) {
		let best = -1;
		let bestValue = -Infinity;
		for (let g = 0; g < groups.length; g++) {
			const c = groups[g][heads[g]];
			if (c && value(c) > bestValue) [best, bestValue] = [g, value(c)];
		}
		if (best < 0) return undefined;
		picked.push(groups[best][heads[best]++]);
		sum += bestValue;
	}
	return { sum, picked };
}

function sortedResult(team: TeamPet[], stat: TeamStat): TeamResult {
	const result = evaluateTeam(team, stat);
	const order = result.pets
		.map((pet, i) => ({ pet, value: result.values[i] }))
		.sort(
			(x, y) => y.value - x.value || (x.pet.key < y.pet.key ? -1 : x.pet.key > y.pet.key ? 1 : 0)
		);
	return { ...result, pets: order.map((o) => o.pet), values: order.map((o) => o.value) };
}

function superChoices(pool: Candidate[], stat: TeamStat, max: number): Candidate[][] {
	const groups = new Map<string, Candidate[]>();
	for (const c of pool.filter((c) => c.pet.super)) {
		const key = `${teamUpBonus(c.pet)}|${c.l}|${stat === 'Bubbles' ? `${superBubbleBoost(c.pet)}|${superBubbleSpeed(c.pet)}` : ''}`;
		const group = groups.get(key);
		if (group) group.push(c);
		else groups.set(key, [c]);
	}
	const sorted = [...groups.values()].map((g) => takeCopies(g.sort(byA), max));
	const out: Candidate[][] = [];
	const walk = (g: number, picked: Candidate[]) => {
		if (g === sorted.length) return void out.push(picked);
		for (let k = 0; k <= Math.min(sorted[g].length, max - picked.length); k++)
			walk(g + 1, [...picked, ...sorted[g].slice(0, k)]);
	};
	walk(0, []);
	return out;
}

function optimizeTeamCore(
	inventory: readonly TeamPet[],
	stat: TeamStat,
	size: number,
	maxSupers: number,
	locked: readonly TeamPet[] = []
): TeamResult {
	const n = Math.max(0, Math.floor(size));
	const offset = stat === 'Bubbles' ? 0 : 1;
	const pool = inventory.map((pet) =>
		candidate({ ...pet, enchants: bestEnchants(pet, stat) }, stat)
	);
	const regular = pool.filter((c) => !c.pet.super);
	const own = (c: Candidate, factor: number) => {
		if (!c.has) return 0;
		const value = baseStats(c.pet.petId)[stat] * factor * variantMultiplier(c.pet);
		return (stat === 'Bubbles' ? Math.round(value) : value) - offset;
	};

	let best = { value: -Infinity, team: [] as TeamPet[] };

	const bonusFor = (rarity: Rarity) =>
		teamUpBonus({ enchants: [bestTeamUp({ petId: '', rarity })!] }) ?? 0;
	const secretBonus = bonusFor('secret');
	const otherBonus = bonusFor('legendary');
	const secrets = groupCandidates(
		regular.filter((c) => c.pet.rarity === 'secret'),
		n
	);
	const others = groupCandidates(
		regular.filter((c) => c.pet.rarity !== 'secret'),
		n
	);
	const count = (groups: Candidate[][]) => groups.reduce((sum, g) => sum + g.length, 0);
	const plain = takeCopies(
		inventory
			.filter((p) => !p.super)
			.map((pet) => candidate({ ...pet, enchants: bestEnchants(pet, stat, false) }, stat))
			.filter((c) => c.has)
			.sort(byA),
		n
	);

	const fixedSupers = locked.filter((p) => p.super).map((p) => candidate(p, stat));
	const fixedRegular = locked.filter((p) => !p.super);
	const remainingSupers = Math.max(0, maxSupers - fixedSupers.length);
	for (const optionalSupers of superChoices(pool, stat, Math.min(remainingSupers, n))) {
		const chosenSupers = [...fixedSupers, ...optionalSupers];
		const ks = optionalSupers.length;
		const sum = (f: (pet: TeamPet) => number) =>
			stat === 'Bubbles'
				? chosenSupers.reduce((total, c) => total + Math.round(f(c.pet) * 100), 0) / 100
				: 0;
		const boost = sum(superBubbleBoost);
		const rate = 1 + sum(superBubbleSpeed);
		const consider = (value: number, team: Candidate[]) => {
			if (value * rate > best.value + 1e-9)
				best = { value: value * rate, team: team.map((c) => c.pet) };
		};
		const superBonus = chosenSupers.reduce((sum, c) => sum + (teamUpBonus(c.pet) ?? 0), 0);
		const support = fixedRegular.map((p) =>
			candidate({ ...p, enchants: bestEnchants(p, stat) }, stat)
		);
		const supportBonus = support.reduce((sum, c) => sum + (teamUpBonus(c.pet) ?? 0), 0);
		for (let s = 0; s <= Math.min(count(secrets), n - ks); s++) {
			for (let t = 0; t <= Math.min(count(others), n - ks - s); t++) {
				const factor =
					1 +
					Math.round((superBonus + supportBonus + s * secretBonus + t * otherBonus) * 100) / 100;
				const value = (c: Candidate) => own(c, factor + c.l + boost);
				const top = takeTop(secrets, s, value);
				const rest = takeTop(others, t, value);
				if (top && rest) {
					const fixedValue = [...chosenSupers, ...support].reduce(
						(sum, c) => sum + own(c, (teamUpBonus(c.pet) === null ? 1 : factor) + c.l + boost),
						0
					);
					const regularValue = (c: Candidate) => own(c, factor + c.l + boost);
					consider(
						fixedValue +
							[...top.picked, ...rest.picked].reduce((sum, c) => sum + regularValue(c), 0),
						[...chosenSupers, ...support, ...top.picked, ...rest.picked]
					);
				}
			}
		}

		const plainFixed = fixedRegular.map((p) =>
			candidate({ ...p, enchants: bestEnchants(p, stat, false) }, stat)
		);
		const plainValues = plain
			.map((c) => ({ c, value: own(c, 1 + c.l + boost) }))
			.filter((p) => p.value > 0)
			.slice(0, n - ks);
		const fixedPlainValue = [...chosenSupers, ...plainFixed].reduce(
			(sum, c) =>
				sum +
				own(
					c,
					(teamUpBonus(c.pet) === null ? 1 : 1 + Math.round(superBonus * 100) / 100) + c.l + boost
				),
			0
		);
		consider(fixedPlainValue + plainValues.reduce((sum, p) => sum + p.value, 0), [
			...chosenSupers,
			...plainFixed,
			...plainValues.map((p) => p.c)
		]);
	}

	return sortedResult(best.team, stat);
}

function copyIndex(key: string, copyKey: string): number | undefined {
	if (copyKey === key) return 0;
	if (!copyKey.startsWith(`${key}#`)) return undefined;
	const suffix = copyKey.slice(key.length + 1);
	const index = Number(suffix);
	return Number.isSafeInteger(index) && index > 0 && String(index) === suffix ? index : undefined;
}

function instanceKey(key: string, index: number): string {
	return index === 0 ? key : `${key}#${index}`;
}

function findPetCopy(
	byKey: ReadonlyMap<string, TeamPet>,
	key: string
): { pet: TeamPet; index: number } | undefined {
	const direct = byKey.get(key);
	if (direct && direct.amount >= 1) return { pet: direct, index: 0 };
	const split = key.lastIndexOf('#');
	if (split < 0) return undefined;
	const pet = byKey.get(key.slice(0, split));
	const index = pet && copyIndex(pet.key, key);
	return pet && index !== undefined && index < pet.amount ? { pet, index } : undefined;
}

export function optimizeTeam(
	inventory: readonly TeamPet[],
	stat: TeamStat,
	size: number,
	constraints: TeamConstraints = { locked: [], ignored: [] },
	maxSupers = DEFAULT_SUPER_EQUIPS
): TeamResult {
	if (!constraints.locked.length && !constraints.ignored.length)
		return optimizeTeamCore(inventory, stat, size, maxSupers);

	const counts = new Map<string, number>();
	const matching = new Map<string, { pet: TeamPet; index: number }>();
	const byKey = new Map(inventory.map((pet) => [pet.key, pet]));
	for (const pet of inventory) {
		const count = Math.max(0, Math.floor(pet.amount));
		counts.set(pet.key, count);
	}
	for (const key of [...constraints.locked, ...constraints.ignored]) {
		const match = findPetCopy(byKey, key);
		if (match) matching.set(key, match);
	}

	const lockedKeys = new Set(constraints.locked.filter((key) => matching.has(key)));
	const ignoredKeys = new Set(
		constraints.ignored.filter((key) => matching.has(key) && !lockedKeys.has(key))
	);
	const teamSize = Math.max(0, Math.floor(size));
	const locked: { key: string; pet: TeamPet; index: number }[] = [];
	const seenLocked = new Set<string>();
	let lockedSupers = 0;
	for (const key of constraints.locked) {
		const match = matching.get(key);
		if (!match || seenLocked.has(key) || locked.length >= teamSize) continue;
		if (match.pet.super && lockedSupers >= maxSupers) continue;
		locked.push({ key, ...match });
		seenLocked.add(key);
		if (match.pet.super) lockedSupers++;
	}

	const reserved = new Map<string, Set<number>>();
	for (const { pet, index } of locked) {
		const indices = reserved.get(pet.key) ?? new Set<number>();
		indices.add(index);
		reserved.set(pet.key, indices);
	}
	for (const key of ignoredKeys) {
		const { pet, index } = matching.get(key)!;
		const indices = reserved.get(pet.key) ?? new Set<number>();
		indices.add(index);
		reserved.set(pet.key, indices);
	}

	const available: TeamPet[] = [];
	const availableKeys = new Map<string, string[]>();
	for (const pet of inventory) {
		const count = counts.get(pet.key) ?? 0;
		const excluded = reserved.get(pet.key) ?? new Set<number>();
		const amount = count - excluded.size;
		if (amount <= 0) continue;

		const keys: string[] = [];
		for (let i = 0; i < count && keys.length < Math.min(amount, teamSize); i++) {
			if (!excluded.has(i)) keys.push(instanceKey(pet.key, i));
		}
		const temporaryKey = `\0${available.length}`;
		available.push({ ...pet, key: temporaryKey, amount });
		availableKeys.set(temporaryKey, keys);
	}

	const lockedPets = locked.map(({ key, pet }) => ({ ...pet, key, amount: 1 }));
	const result = optimizeTeamCore(available, stat, teamSize - locked.length, maxSupers, lockedPets);
	const optimizedPets = result.pets.map((pet) => {
		const [source, suffix] = pet.key.split('#');
		const keys = availableKeys.get(source);
		return keys ? { ...pet, key: keys[suffix ? Number(suffix) : 0] } : pet;
	});
	return sortedResult(optimizedPets, stat);
}
