import {
	canTargetEgg,
	isScheduled,
	type EggDef,
	type GameData,
	type PetDef,
	type Selection,
	type SourceDef
} from '#lib/calc/index.js';
import type { ChanceDisplayMode } from '#lib/results/chance-format.js';
import type { HatchTimeMode } from '#lib/results/hatch-time-options.js';
import { sanitizePetAggregates, type PetAggregateId } from '#lib/results/pet-aggregates.js';
import { clamp } from '#lib/utils.js';
import mechanics from '../assets/data/mechanics.json';

export type SourceSetting = true | { level: string } | { count: number } | { options: string[] };

export interface HatchSettings {
	egg: string;
	eggState?: string;
	infinityWorld: string;
	eggsPerHatch: number;
	sessionMinutes: number;
	chanceDisplay: ChanceDisplayMode;
	compactChances: boolean;
	petTable: HatchTimeMode | '';
	petAggregates: PetAggregateId[];
	hideNonSpecialPets: boolean;
	hideLegendaryPets: boolean;
	bounties: Record<string, string | null>;
	sources: Record<string, SourceSetting>;
}

export const DEFAULT_SETTINGS: Readonly<HatchSettings> = {
	egg: 'infinity-egg',
	infinityWorld: 'the-overworld',
	eggsPerHatch: 1,
	sessionMinutes: 60,
	chanceDisplay: 'auto',
	compactChances: false,
	petTable: 'range',
	petAggregates: [],
	hideNonSpecialPets: false,
	hideLegendaryPets: false,
	bounties: {},
	sources: { 'pets-mastery': { level: 'level-6' } }
};

export function defaultSettings(): HatchSettings {
	return structuredClone(DEFAULT_SETTINGS) as HatchSettings;
}

export function toSelection(data: GameData, settings: HatchSettings, date = new Date()): Selection {
	const egg = data.eggs.find((e) => e.id === settings.egg);
	const bounty = egg && bountyFor(data, settings, egg, date);
	return {
		sources: settings.sources,
		slots: Object.fromEntries(data.slots.map((slot) => [slot.id, [settings.egg]])),
		date,
		eggsPerHatch: settings.eggsPerHatch,
		infinityWorld: settings.infinityWorld,
		injections: { [BOUNTY_INJECTION]: bounty ? [bounty] : [] }
	};
}

export function sourceApplies(data: GameData, source: SourceDef, egg: EggDef): boolean {
	if (source.scales?.length) {
		return source.scales.some((scale) => {
			const target = data.sources.find((s) => s.id === scale.source);
			return !!target && sourceApplies(data, target, egg);
		});
	}
	if (source.effects.length === 0) return true;
	return source.effects.some(
		(effect) =>
			canTargetEgg(data, effect.eggs, egg) &&
			(!effect.when?.eggs || canTargetEgg(data, effect.when.eggs, egg))
	);
}

export type SettingRow =
	| { kind: 'select'; id: string; source: SourceDef; other?: SourceDef }
	| { kind: 'options' | 'number' | 'checkbox'; id: string; source: SourceDef }
	| { kind: 'multiselect'; id: string; category: string; sources: SourceDef[] };
export type SelectRow = Extract<SettingRow, { kind: 'select' }>;

function controlRow(source: SourceDef, other?: SourceDef): SettingRow {
	if (source.levels) return { kind: 'select', id: source.id, source, other };
	if (source.options) return { kind: 'options', id: source.id, source };
	if (source.count) return { kind: 'number', id: source.id, source };
	return { kind: 'checkbox', id: source.id, source };
}

export function sectionRows(
	data: GameData,
	egg: EggDef,
	categories: readonly string[],
	multiselect = false
): SettingRow[] {
	const sources = data.sources.filter(
		(s) => categories.includes(s.category) && !s.automatic && sourceApplies(data, s, egg)
	);
	const other = new Map<string, SourceDef>();
	for (const source of sources.filter((s) => s.count)) {
		for (const id of source.overrides ?? []) {
			const target = sources.find((s) => s.id === id && s.levels && s.category === source.category);
			if (target) other.set(target.id, source);
		}
	}
	const otherIds = new Set([...other.values()].map((s) => s.id));
	return categories.flatMap((category) => {
		const list = sources.filter((s) => s.category === category && !otherIds.has(s.id));
		const toggles = multiselect ? list.filter((s) => !s.levels && !s.count && !s.options) : [];
		const rows = list
			.filter((s) => !toggles.includes(s))
			.map((s) => controlRow(s, other.get(s.id)));
		if (toggles.length)
			rows.unshift({ kind: 'multiselect', id: category, category, sources: toggles });
		return rows;
	});
}

export function selectOptions(row: SelectRow): { value: string; label?: string; level?: string }[] {
	const levels = (row.source.levels ?? []).map((l) => ({
		value: l.id,
		label: l.name,
		level: l.id
	}));
	const other = row.other ? [{ value: row.other.id, label: row.other.name }] : [];
	return row.source.optionOrder === 'ascending'
		? [...levels, ...other]
		: [...levels.reverse(), ...other];
}

export function selectValue(settings: HatchSettings, row: SelectRow): string {
	if (row.other && row.other.id in settings.sources) return row.other.id;
	const value = settings.sources[row.id];
	return typeof value === 'object' && 'level' in value ? value.level : '';
}

export function setSelectValue(settings: HatchSettings, row: SelectRow, value: string) {
	if (row.other && value === row.other.id) {
		delete settings.sources[row.id];
		settings.sources[row.other.id] ??= { count: 0 };
		return;
	}
	if (row.other) delete settings.sources[row.other.id];
	if (!value) delete settings.sources[row.id];
	else settings.sources[row.id] = { level: value };
}

export function setToggle(settings: HatchSettings, id: string, on: boolean) {
	if (on) settings.sources[id] = true;
	else delete settings.sources[id];
}

export function setToggles(settings: HatchSettings, sources: SourceDef[], ids: string[]) {
	for (const s of sources) setToggle(settings, s.id, ids.includes(s.id));
}

export function hasOption(settings: HatchSettings, id: string, option: string): boolean {
	const value = settings.sources[id];
	return typeof value === 'object' && 'options' in value && value.options.includes(option);
}

export function setOption(settings: HatchSettings, source: SourceDef, option: string, on: boolean) {
	const options = (source.options ?? [])
		.map((o) => o.id)
		.filter((o) => (o === option ? on : hasOption(settings, source.id, o)));
	if (options.length) settings.sources[source.id] = { options };
	else delete settings.sources[source.id];
}

export function getCount(settings: HatchSettings, id: string): number | undefined {
	const value = settings.sources[id];
	return typeof value === 'object' && 'count' in value ? value.count : undefined;
}

export function setCount(
	settings: HatchSettings,
	source: SourceDef,
	value: number | null | undefined
) {
	const count = clamp(Math.trunc(Number(value) || 0), 0, source.count?.max ?? Infinity);
	settings.sources[source.id] = { count };
}

export const MAX_EGGS_PER_HATCH = mechanics.hatch.maxEggsPerHatch;

export function sanitizeEggsPerHatch(value: number | null | undefined): number {
	return value != null && Number.isFinite(value)
		? clamp(Math.trunc(value), 1, MAX_EGGS_PER_HATCH)
		: 1;
}

export function sanitizeManualStat(value: number | null | undefined): number | undefined {
	return value != null && Number.isFinite(value) && value >= 1 ? Math.trunc(value) : undefined;
}

export function setPetAggregates(settings: HatchSettings, ids: readonly string[]) {
	settings.petAggregates = sanitizePetAggregates(ids);
}

export interface EnchantGroup {
	id: string;
	base: SourceDef;
	plus?: SourceDef;
}

export function enchantGroups(data: GameData, egg: EggDef, category: string): EnchantGroup[] {
	const family = new Map(data.superEnchants.map((e) => [e.id, e.family]));
	const groups: (EnchantGroup & { family?: string })[] = [];
	for (const source of data.sources) {
		if (source.category !== category || !sourceApplies(data, source, egg)) continue;
		const pair = family.has(source.id)
			? groups.find((g) => g.family === family.get(source.id))
			: undefined;
		if (pair) pair.plus = source;
		else groups.push({ id: source.id, base: source, family: family.get(source.id) });
	}
	return groups;
}

export const BOUNTY_INJECTION = 'secret-bounty';

const bountyInjection = (data: GameData) => data.injections.find((i) => i.id === BOUNTY_INJECTION);

export function bountyPets(data: GameData): PetDef[] {
	const ids = bountyInjection(data)?.pets.map((p) => p.id) ?? [];
	const pets = new Map(data.pets.map((p) => [p.id, p]));
	return ids.map((id) => pets.get(id)).filter((p): p is PetDef => !!p);
}

export function scheduledBounty(data: GameData, egg: EggDef, date: Date): string | null {
	const entry = bountyInjection(data)?.schedule.find(
		(e) => isScheduled(e, date) && canTargetEgg(data, e.eggs, egg)
	);
	return entry?.pet ?? null;
}

export function bountyFor(
	data: GameData,
	settings: HatchSettings,
	egg: EggDef,
	date: Date
): string | null {
	return egg.id in settings.bounties ? settings.bounties[egg.id] : scheduledBounty(data, egg, date);
}

export function setBounty(
	data: GameData,
	settings: HatchSettings,
	egg: EggDef,
	date: Date,
	pet: string | null
) {
	if (pet === scheduledBounty(data, egg, date)) delete settings.bounties[egg.id];
	else settings.bounties[egg.id] = pet;
}
