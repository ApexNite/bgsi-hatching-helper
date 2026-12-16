import type {
	Condition,
	EggDef,
	EggSelector,
	EggTarget,
	GameData,
	PetSelector,
	Rarity,
	Selection,
	SourceDef
} from './types';

export interface ActiveSource {
	def: SourceDef;
	levelIndex: number;
	level?: string;
	count: number;
	options: string[];
	factor: number;
}

export interface PetContext {
	id: string;
	rarity: Rarity;
	tags: string[];
	baseChance: number;
	sourceBaseChance?: number;
}

export interface EvalContext {
	selection: Selection;
	active: Map<string, ActiveSource>;
	slots: Map<string, Set<string>>;
	date: Date;
	egg?: EggDef;
	pet?: PetContext;
	eggRarities?: Set<Rarity>;
	manualKeepStages?: Record<string, string[]>;
}

export function resolveSources(data: GameData, selection: Selection): Map<string, ActiveSource> {
	const selected = new Map<string, ActiveSource>();
	for (const def of data.sources) {
		const raw = def.automatic ? true : selection.sources?.[def.id];
		if (raw === undefined || raw === false) continue;
		const sel = raw === true ? {} : raw;
		let levelIndex = -1;
		if (def.levels) {
			levelIndex = def.levels.findIndex((l) => l.id === sel.level);
			if (levelIndex < 0) continue;
		}
		let count = 0;
		if (def.count) {
			count = Math.min(sel.count ?? 0, def.count.max ?? Infinity);
			if (!(count > 0)) continue;
		}
		let options: string[] = [];
		if (def.options) {
			options = (sel.options ?? []).filter((o) => def.options!.some((d) => d.id === o));
			if (!options.length) continue;
		}
		selected.set(def.id, {
			def,
			levelIndex,
			level: def.levels?.[levelIndex]?.id,
			count,
			options,
			factor: 1
		});
	}

	const overridden = new Set<string>();
	for (const s of selected.values()) for (const id of s.def.overrides ?? []) overridden.add(id);
	for (const id of overridden) selected.delete(id);

	for (const s of selected.values()) {
		for (const scale of s.def.scales ?? []) {
			const target = selected.get(scale.source);
			if (target) target.factor *= scale.factor;
		}
	}
	return selected;
}

export function effectiveEgg(egg: EggDef, stateId?: string): EggDef {
	if (stateId === undefined) return egg;
	const state = egg.states?.find((s) => s.id === stateId);
	if (!state) throw new Error(`Egg "${egg.id}" has no state "${stateId}"`);
	return {
		...egg,
		id: state.matchesEggId ? egg.id : `${egg.id}:${state.id}`,
		name: `${state.name} ${egg.name}`,
		tags: state.tags,
		pets: state.pets,
		states: undefined
	};
}

function slotCandidates(data: GameData): Map<string, EggDef> {
	const out = new Map<string, EggDef>();
	for (const egg of data.eggs) {
		out.set(egg.id, egg);
		for (const state of egg.states ?? []) {
			out.set(`${egg.id}:${state.id}`, {
				...effectiveEgg(egg, state.id),
				id: `${egg.id}:${state.id}`
			});
		}
	}
	return out;
}

export function resolveSlots(data: GameData, selection: Selection): Map<string, Set<string>> {
	const eggs = slotCandidates(data);
	const result = new Map<string, Set<string>>();
	for (const slot of data.slots) {
		const placed = (selection.slots?.[slot.id] ?? [])
			.map((id) => eggs.get(id))
			.filter((egg): egg is EggDef => !!egg && matchEggStatic(slot.eligible, egg))
			.slice(0, slot.max)
			.map((egg) => egg.id);
		for (const id of [...placed]) {
			const [parent, state] = id.split(':');
			if (
				state &&
				data.eggs.find((e) => e.id === parent)?.states?.find((s) => s.id === state)?.matchesEggId
			)
				placed.push(parent);
		}
		result.set(slot.id, new Set(placed));
	}
	return result;
}

function matchEggStatic(sel: Omit<EggSelector, 'slot'>, egg: EggDef): boolean {
	if (sel.ids && !sel.ids.includes(egg.id)) return false;
	if (sel.tags && !sel.tags.some((t) => egg.tags.includes(t))) return false;
	if (sel.worlds && !(egg.world && sel.worlds.includes(egg.world))) return false;
	return true;
}

export function canTargetEgg(data: GameData, target: EggTarget, egg: EggDef): boolean {
	if (target === 'all') return true;
	if (!matchEggStatic(target, egg)) return false;
	const slot = target.slot === undefined ? undefined : data.slots.find((s) => s.id === target.slot);
	return !slot || matchEggStatic(slot.eligible, egg);
}

export function matchEgg(target: EggTarget, ctx: EvalContext): boolean {
	if (target === 'all') return true;
	const egg = ctx.egg;
	if (!egg || !matchEggStatic(target, egg)) return false;
	if (target.slot !== undefined && !ctx.slots.get(target.slot)?.has(egg.id)) return false;
	return true;
}

export function matchPet(sel: PetSelector, pet: PetContext | undefined): boolean {
	if (!pet) return false;
	if (sel.ids && !sel.ids.includes(pet.id)) return false;
	if (sel.rarities && !sel.rarities.includes(pet.rarity)) return false;
	if (sel.tags && !sel.tags.some((t) => pet.tags.includes(t))) return false;
	if (sel.excludeTags && sel.excludeTags.some((t) => pet.tags.includes(t))) return false;
	if (sel.maxBaseChance !== undefined && !(pet.baseChance <= sel.maxBaseChance)) return false;
	if (
		sel.maxSourceBaseChance !== undefined &&
		!((pet.sourceBaseChance ?? pet.baseChance) <= sel.maxSourceBaseChance)
	)
		return false;
	return true;
}

export function utcDateString(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function isScheduled(entry: { date?: string; weekday?: number }, date: Date): boolean {
	return entry.date !== undefined
		? entry.date === utcDateString(date)
		: entry.weekday === date.getUTCDay();
}

function levelAtLeast(ctx: EvalContext, sourceId: string, level: string): boolean {
	const s = ctx.active.get(sourceId);
	if (!s?.def.levels) return false;
	return s.levelIndex >= s.def.levels.findIndex((l) => l.id === level);
}

export function checkCondition(c: Condition | undefined, ctx: EvalContext): boolean {
	if (!c) return true;
	if (c.sourcesActive && !c.sourcesActive.every((id) => ctx.active.has(id))) return false;
	if (c.sourcesInactive && c.sourcesInactive.some((id) => ctx.active.has(id))) return false;
	for (const [id, level] of Object.entries(c.minLevels ?? {})) {
		if (!levelAtLeast(ctx, id, level)) return false;
	}
	for (const [id, min] of Object.entries(c.minCounts ?? {})) {
		if (!((ctx.active.get(id)?.count ?? 0) >= min)) return false;
	}
	if (c.eggs && !matchEgg(c.eggs, ctx)) return false;
	if (c.pets && !matchPet(c.pets, ctx.pet)) return false;
	if (
		c.eggContainsRarities &&
		ctx.eggRarities &&
		!c.eggContainsRarities.some((r) => ctx.eggRarities!.has(r))
	)
		return false;
	if (c.weekdays && !c.weekdays.includes(ctx.date.getUTCDay())) return false;
	if (c.dates && !c.dates.includes(utcDateString(ctx.date))) return false;
	if (c.anyOf && !c.anyOf.some((sub) => checkCondition(sub, ctx))) return false;
	return true;
}
