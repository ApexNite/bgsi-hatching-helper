import pets from '../assets/data/pets.json';
import superEnchants from '../assets/data/super-enchants.json';
import type { PetDef, Rarity } from '../calc/types';
import { loadPetStats } from './pet-stats';

export const TEAM_STATS = ['Bubbles', 'Coins', 'Gems', 'Tickets', 'Pearls', 'Candycorn26'] as const;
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

const { pets: statRecords, rules } = loadPetStats();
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
const superEnchantNames = new Map(superEnchants.map((e) => [e.id, e.name]));

const enchantMaxLevels = rules.enchantMaxLevels as Record<string, number>;
const enchantColors = rules.enchantColors as Record<string, string | undefined>;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function enchantColor(id: string): string | undefined {
	return Object.hasOwn(enchantColors, id) ? enchantColors[id] : undefined;
}

export function enchantName(id: string): string {
	return (
		superEnchantNames.get(id) ??
		id
			.split('-')
			.map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
			.join(' ')
	);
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
	let teamMultiplier = 1;
	const seen = new Set<string>();
	for (const pet of team) {
		if (seen.has(pet.key)) continue;
		seen.add(pet.key);
		teamMultiplier += teamUpBonus(pet) ?? 0;
	}
	const bubbleBoost = team.reduce((sum, pet) => sum + superBubbleBoost(pet), 0);
	const bubbleSpeed = team.reduce((sum, pet) => sum + superBubbleSpeed(pet), 0);
	return { teamMultiplier, bubbleBoost, bubbleSpeed };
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
		.sort((x, y) => y.value - x.value);
	return { ...result, pets: order.map((o) => o.pet), values: order.map((o) => o.value) };
}

function superChoices(pool: Candidate[], stat: TeamStat, max: number): Candidate[][] {
	const groups = new Map<string, Candidate[]>();
	for (const c of pool.filter((c) => c.pet.super)) {
		const key = stat === 'Bubbles' ? `${superBubbleBoost(c.pet)}|${superBubbleSpeed(c.pet)}` : '';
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

export function optimizeTeam(
	inventory: readonly TeamPet[],
	stat: TeamStat,
	size: number
): TeamResult {
	const n = Math.max(0, Math.floor(size));
	const offset = stat === 'Bubbles' ? 0 : 1;
	const pool = inventory.map((pet) =>
		candidate({ ...pet, enchants: bestEnchants(pet, stat) }, stat)
	);
	const regular = pool.filter((c) => !c.pet.super);
	const own = (c: Candidate, factor: number) => (c.has ? c.a * factor - offset : 0);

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
			.filter((p) => !p.super && !p.shiny && p.rarity !== 'secret')
			.map((pet) => candidate({ ...pet, enchants: bestEnchants(pet, stat, false) }, stat))
			.filter((c) => c.has)
			.sort(byA),
		n
	);

	for (const chosenSupers of superChoices(pool, stat, Math.min(rules.maxSupersEquipped, n))) {
		const ks = chosenSupers.length;
		const sum = (f: (pet: TeamPet) => number) =>
			stat === 'Bubbles' ? chosenSupers.reduce((total, c) => total + f(c.pet), 0) : 0;
		const boost = sum(superBubbleBoost);
		const rate = 1 + sum(superBubbleSpeed);
		const consider = (value: number, team: Candidate[]) => {
			if (value * rate > best.value + 1e-9)
				best = { value: value * rate, team: team.map((c) => c.pet) };
		};
		const superValue = chosenSupers.reduce((sum, c) => sum + own(c, 1 + boost), 0);
		for (let s = 0; s <= Math.min(count(secrets), n - ks); s++) {
			for (let t = 0; t <= Math.min(count(others), n - ks - s); t++) {
				const factor = 1 + s * secretBonus + t * otherBonus + boost;
				const value = (c: Candidate) => own(c, factor + c.l);
				const top = takeTop(secrets, s, value);
				const rest = takeTop(others, t, value);
				if (top && rest) {
					consider(superValue + top.sum + rest.sum, [
						...chosenSupers,
						...top.picked,
						...rest.picked
					]);
				}
			}
		}

		const plainValues = plain
			.map((c) => ({ c, value: own(c, 1 + c.l + boost) }))
			.filter((p) => p.value > 0)
			.slice(0, n - ks);
		consider(superValue + plainValues.reduce((sum, p) => sum + p.value, 0), [
			...chosenSupers,
			...plainValues.map((p) => p.c)
		]);
	}

	return sortedResult(best.team, stat);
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
