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
	'IceCrystal',
	'HolidayBells'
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

const { pets: statRecords, rules } = loadPetStats();
export const DEFAULT_SUPER_EQUIPS = rules.defaultSuperEquips;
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

export function bestTeamUp(pet: Pick<TeamPet, 'petId' | 'rarity'>): TeamEnchant | undefined {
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
			{ length: Math.min(pet.amount, pet.super ? DEFAULT_SUPER_EQUIPS : maxCopies) },
			(_, i) => ({
				...pet,
				key: i === 0 ? pet.key : `${pet.key}#${i}`,
				amount: 1,
				enchants: bestEnchants(pet, stat, teamUp)
			})
		)
	);
}
