import pets from '../assets/data/pets.json';
import enchants from '../assets/data/enchants.json';
import superEnchants from '../assets/data/super-enchants.json';
import type { PetDef, Rarity } from '../calc/types';
import { loadPetStats } from './pet-stats';

export const TEAM_STATS = [
	'Bubbles',
	'Coins',
	'Gems',
	'Tickets',
	'Pearls',
	'Candycanes',
	'Iceshards'
] as const;
export type TeamStat = (typeof TEAM_STATS)[number];

export interface TeamEnchant {
	id: string;
	level: number;
}

export interface TeamPet {
	key: string;
	uid: string;
	account: string;
	petId: string;
	name: string;
	rarity: Rarity;
	amount: number;
	shiny: boolean;
	mythic: boolean;
	xl: boolean;
	super: boolean;
	enchants: TeamEnchant[];
}

export interface TeamContext {
	teamMultiplier: number;
	bubbleBoost: number;
	bubbleSpeed: number;
}

export interface TeamResult {
	stat: TeamStat;
	pets: TeamPet[];
	values: number[];
	total: number;
	bubblesPerSecond: number | null;
	context: TeamContext;
}

export interface TeamConstraints {
	locked: readonly string[];
	ignored: readonly string[];
}

export function activeConstraints(
	inventory: readonly TeamPet[],
	constraints: Record<TeamStat, TeamConstraints>,
	maxLocks: number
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
			if (pet.super && supers >= MAX_SUPERS_EQUIPPED) continue;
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

const { pets: statRecords, rules } = loadPetStats();
export const MAX_SUPERS_EQUIPPED = rules.maxSupersEquipped;
const catalog = pets as PetDef[];
const statsById = new Map(statRecords.map((s) => [s.id, s.stats]));
const tierById = new Map(statRecords.map((s) => [s.id, s.tier ?? 1]));
const petByName = new Map(catalog.map((p) => [p.name, p]));

const superValues = (ids: string[]) =>
	new Map(
		superEnchants.filter((e) => ids.includes(e.id)).map((e) => [e.id, Number(e.effect.value) / 100])
	);
const superBubbleValue = superValues(rules.teamBubbleSuperEnchants);
const superSpeedValue = superValues(rules.bubbleSpeedSuperEnchants);

const teamUpRules = rules.enchants.teamUp as Record<string, number[]>;
const enchantNames = new Map([
	['team-up', 'Team Up'],
	['gleaming', 'Gleaming'],
	['looter', 'Looter'],
	['bubbler', 'Bubbler'],
	['infinity', 'Infinity'],
	['magnetism', 'Magnetism'],
	['determination', 'Determination'],
	...enchants.map((e): [string, string] => [e.id, e.name]),
	...superEnchants.map((e): [string, string] => [e.id, e.name])
]);

const enchantMaxLevels = rules.enchantMaxLevels as Record<string, number>;
const enchantColors = rules.enchantColors as Record<string, string | undefined>;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function enchantColor(id: string): string | undefined {
	return Object.hasOwn(enchantColors, id) ? enchantColors[id] : undefined;
}

export function enchantName(id: string): string {
	return enchantNames.get(id) ?? id;
}

export function enchantLabel(enchant: TeamEnchant): string {
	const name = enchantName(enchant.id);
	if ((enchantMaxLevels[enchant.id] ?? 1) <= 1) return name;
	return `${name} ${ROMAN[enchant.level - 1] ?? enchant.level}`;
}

export function findPetByName(name: string): PetDef | undefined {
	return petByName.get(name);
}

export function baseStats(petId: string): Record<string, number> {
	return statsById.get(petId) ?? {};
}

export function petTier(petId: string): number {
	return tierById.get(petId) ?? 1;
}

export function variantMultiplier(pet: Pick<TeamPet, 'shiny' | 'mythic' | 'xl'>) {
	const { add, multiply } = rules.variantMultiplier;
	let m = rules.variantMultiplier.base + add.maxLevel;
	if (pet.shiny) m += add.shiny;
	if (pet.mythic) m += add.mythic;
	if (pet.xl) m *= multiply.xl;
	return m;
}

function enchantPercent(levels: number[], level: number): number {
	return (levels[level - 1] ?? 0) / 100;
}

export function teamUpBonus(pet: Pick<TeamPet, 'enchants'>): number | null {
	for (const e of pet.enchants) {
		const levels = teamUpRules[e.id];
		if (levels) return enchantPercent(levels, e.id === 'determination' ? 1 : e.level);
	}
	return null;
}

function enchantLevel(pet: Pick<TeamPet, 'enchants'>, id: string): number {
	return pet.enchants.find((e) => e.id === id)?.level ?? 0;
}

export function statEnchantBonus(pet: Pick<TeamPet, 'enchants'>, stat: TeamStat): number {
	if (stat === 'Gems') return 0;
	const id = stat === 'Bubbles' ? 'bubbler' : 'looter';
	const level = enchantLevel(pet, id);
	return level > 0 ? enchantPercent(rules.enchants[id], level) : 0;
}

export function superBubbleBoost(pet: Pick<TeamPet, 'super' | 'enchants'>): number {
	if (!pet.super) return 0;
	return pet.enchants.reduce((sum, e) => sum + (superBubbleValue.get(e.id) ?? 0), 0);
}

export function superBubbleSpeed(pet: Pick<TeamPet, 'super' | 'enchants'>): number {
	if (!pet.super) return 0;
	return pet.enchants.reduce((sum, e) => sum + (superSpeedValue.get(e.id) ?? 0), 0);
}

export function teamContext(team: readonly TeamPet[]): TeamContext {
	// Sum integer percentages so sorting a team cannot change rounded bubble values.
	let teamBonus = 0;
	const seen = new Set<string>();
	for (const pet of team) {
		if (seen.has(pet.key)) continue;
		seen.add(pet.key);
		teamBonus += Math.round((teamUpBonus(pet) ?? 0) * 100);
	}
	const bubbleBoost = team.reduce((sum, pet) => sum + Math.round(superBubbleBoost(pet) * 100), 0);
	const bubbleSpeed = team.reduce((sum, pet) => sum + Math.round(superBubbleSpeed(pet) * 100), 0);
	return {
		teamMultiplier: 1 + teamBonus / 100,
		bubbleBoost: bubbleBoost / 100,
		bubbleSpeed: bubbleSpeed / 100
	};
}

export function petStat(pet: TeamPet, stat: TeamStat, ctx: TeamContext): number | undefined {
	const base = baseStats(pet.petId)[stat];
	if (base === undefined) return undefined;
	let factor = teamUpBonus(pet) === null ? 1 : ctx.teamMultiplier;
	factor += statEnchantBonus(pet, stat);
	if (stat === 'Bubbles') factor += ctx.bubbleBoost;
	const value = base * factor * variantMultiplier(pet);
	return stat === 'Bubbles' ? Math.round(value) : value;
}

export function evaluateTeam(team: readonly TeamPet[], stat: TeamStat): TeamResult {
	const context = teamContext(team);
	const values = team.map((pet) => petStat(pet, stat, context) ?? 0);
	const has = team.map((pet) => baseStats(pet.petId)[stat] !== undefined);
	const total =
		stat === 'Bubbles'
			? values.reduce((a, b) => a + b, 0)
			: values.reduce((sum, v, i) => sum + (has[i] ? v - 1 : 0), 1);
	const bubblesPerSecond =
		stat === 'Bubbles' ? (total * (1 + context.bubbleSpeed)) / rules.bubbleBlowInterval : null;
	return { stat, pets: [...team], values, total, bubblesPerSecond, context };
}

const specialEnchants = new Set<string>(rules.specialEnchants);
const secretOnlyEnchants = new Set<string>(rules.secretOnlyEnchants);

function maxed(id: string): TeamEnchant {
	return { id, level: enchantMaxLevels[id] ?? 1 };
}

type EnchantTarget = Pick<TeamPet, 'petId' | 'rarity' | 'shiny' | 'super' | 'enchants'>;

function canHaveEnchant(pet: Pick<TeamPet, 'petId' | 'rarity'>, id: string): boolean {
	if (!specialEnchants.has(id)) return true;
	if (pet.rarity === 'secret') return true;
	if (secretOnlyEnchants.has(id)) return false;
	return pet.rarity === 'legendary' && petTier(pet.petId) >= rules.specialLegendaryTier;
}

function bestTeamUp(pet: Pick<TeamPet, 'petId' | 'rarity'>): TeamEnchant | undefined {
	const id = Object.entries(teamUpRules)
		.filter(([id]) => canHaveEnchant(pet, id))
		.sort((x, y) => (y[1].at(-1) ?? 0) - (x[1].at(-1) ?? 0))[0]?.[0];
	return id ? maxed(id) : undefined;
}

function statEnchant(pet: Pick<TeamPet, 'petId' | 'rarity'>, stat: TeamStat) {
	if (stat !== 'Gems') return maxed(stat === 'Bubbles' ? 'bubbler' : 'looter');
	return canHaveEnchant(pet, rules.noStatEnchant) ? maxed(rules.noStatEnchant) : undefined;
}

export function bestEnchants(pet: EnchantTarget, stat: TeamStat, teamUp = true): TeamEnchant[] {
	if (pet.super) return pet.enchants;
	const slots = rules.enchantSlots.base + (pet.shiny ? rules.enchantSlots.shiny : 0);
	const picks = [teamUp ? bestTeamUp(pet) : undefined, statEnchant(pet, stat)];
	return picks.filter((e): e is TeamEnchant => !!e).slice(0, slots);
}

export function withBestEnchants(
	inventory: readonly TeamPet[],
	stat: TeamStat,
	maxCopies: number,
	teamUp = true
): TeamPet[] {
	return inventory.flatMap((pet) =>
		Array.from(
			{ length: Math.min(pet.amount, pet.super ? rules.maxSupersEquipped : maxCopies) },
			(_, i) => ({
				...pet,
				key: i === 0 ? pet.key : `${pet.key}#${i}`,
				amount: 1,
				enchants: bestEnchants(pet, stat, teamUp)
			})
		)
	);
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
	const remainingSupers = Math.max(0, MAX_SUPERS_EQUIPPED - fixedSupers.length);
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
	constraints: TeamConstraints = { locked: [], ignored: [] }
): TeamResult {
	if (!constraints.locked.length && !constraints.ignored.length)
		return optimizeTeamCore(inventory, stat, size);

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
		if (match.pet.super && lockedSupers >= MAX_SUPERS_EQUIPPED) continue;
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
	const result = optimizeTeamCore(available, stat, teamSize - locked.length, lockedPets);
	const optimizedPets = result.pets.map((pet) => {
		const [source, suffix] = pet.key.split('#');
		const keys = availableKeys.get(source);
		return keys ? { ...pet, key: keys[suffix ? Number(suffix) : 0] } : pet;
	});
	return sortedResult(optimizedPets, stat);
}

export interface RawPet {
	Id: string;
	Name: string;
	Amount?: number;
	Shiny?: boolean;
	Mythic?: boolean;
	XL?: boolean;
	Super?: boolean;
	XP?: number;
	Enchants?: { Id: string; Level?: number }[];
}

export interface RawInventory {
	Pets?: RawPet[];
	Teams?: { Name?: string; Pets?: string[] }[];
}

export interface ParsedInventory {
	pets: TeamPet[];
	largestTeam: number;
	unknownNames: string[];
}

export function parseInventory(account: string, data: RawInventory): ParsedInventory {
	const out: TeamPet[] = [];
	const unknown = new Set<string>();
	for (const raw of data.Pets ?? []) {
		const def = findPetByName(raw.Name);
		if (!def) {
			unknown.add(raw.Name);
			continue;
		}
		out.push({
			key: `${account}:${raw.Id}`,
			uid: raw.Id,
			account,
			petId: def.id,
			name: def.name,
			rarity: def.rarity,
			amount: Math.max(1, raw.Amount ?? 1),
			shiny: !!raw.Shiny,
			mythic: !!raw.Mythic,
			xl: !!raw.XL,
			super: !!raw.Super,
			enchants: (raw.Enchants ?? []).map((e) => ({ id: e.Id, level: e.Level ?? 1 }))
		});
	}

	const teams = data.Teams ?? [];
	return {
		pets: out,
		largestTeam: Math.max(0, ...teams.map((t) => t.Pets?.length ?? 0)),
		unknownNames: [...unknown]
	};
}
