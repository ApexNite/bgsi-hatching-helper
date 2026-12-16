import {
	checkCondition,
	effectiveEgg,
	isScheduled,
	matchEgg,
	matchPet,
	resolveSlots,
	resolveSources
} from './context';
import type { EvalContext, PetContext } from './context';
import { applyGuarantee, batchStates, type PeriodicState } from './periodic';
import { evaluateStat, type EvaluateOptions } from './stats';
import { clamp } from '#lib/utils.js';
import type {
	CalculateView,
	EggDef,
	EggResult,
	GameData,
	PetDef,
	PetResult,
	PoolRuleDef,
	Rarity,
	Selection,
	StatDef,
	StatResult,
	VariantInfo
} from './types';

interface Entry {
	pet: PetContext;
	weight: number;
	trueLuck: number;
	def?: PetDef;
	injectedBy?: string;
	exempt: Set<string>;
}

export interface Engine {
	data: GameData;
	evaluateStat(
		statId: string,
		selection: Selection,
		context?: { egg?: string; state?: string; pet?: string }
	): StatResult;
	evaluateStatForEggDef(
		statId: string,
		selection: Selection,
		egg: EggDef | undefined,
		options?: EvaluateOptions & { rarityEgg?: EggDef }
	): StatResult;
	activeSources(selection: Selection): string[];
	calculateEgg(eggId: string, selection: Selection, view?: CalculateView): EggResult;
	eggsPerSecond(selection: Selection, eggId?: string): number;
}

export function variantCombos(ids: string[]): string[][] {
	const out: string[][] = [];
	for (let mask = 1; mask < 1 << ids.length; mask++) {
		out.push(ids.filter((_, i) => mask & (1 << i)));
	}
	return out;
}

export function createEngine(data: GameData): Engine {
	const pets = new Map(data.pets.map((p) => [p.id, p]));
	const eggs = new Map(data.eggs.map((e) => [e.id, e]));
	const stats = new Map(data.stats.map((s) => [s.id, s]));
	const rules = new Map(data.poolRules.map((r) => [r.id, r]));

	const requiredLookup = <T>(map: Map<string, T>, id: string, kind: string): T => {
		const value = map.get(id);
		if (!value) throw new Error(`Unknown ${kind} "${id}"`);
		return value;
	};
	const getStat = (id: string): StatDef => {
		return requiredLookup(stats, id, 'stat');
	};
	const getEgg = (id: string): EggDef => {
		return requiredLookup(eggs, id, 'egg');
	};

	const manualKeepStages: Record<string, string[]> = {};
	for (const line of data.menuDisplay.lines) {
		(manualKeepStages[line.stat] ??= []).push(...(line.excludeStages ?? []));
	}

	function baseContext(selection: Selection, egg?: EggDef): EvalContext {
		const ctx: EvalContext = {
			selection,
			active: resolveSources(data, selection),
			slots: resolveSlots(data, selection),
			date: selection.date ?? new Date(),
			egg,
			manualKeepStages
		};
		if (egg?.id) {
			const infinity = egg.infinity;
			const pool = infinity
				? data.eggs
						.filter(
							(source) =>
								selection.infinityWorld !== undefined &&
								source.infinityPool === selection.infinityWorld
						)
						.flatMap((source) => source.pets)
				: egg.pets;
			const entries = pool.filter(
				(entry) =>
					entry.chance > 0 &&
					(!infinity ||
						infinity.rarities.some(
							(row) => row.rarity === pets.get(entry.id)!.rarity && row.chance > 0
						))
			);
			ctx.eggRarities = new Set([
				...entries.map((entry) => pets.get(entry.id)!.rarity),
				...injectedEntries(egg, ctx, new Set(pool.map((entry) => entry.id)))
					.filter((entry) => entry.pet.baseChance > 0)
					.map((entry) => entry.pet.rarity)
			]);
		}
		return ctx;
	}

	const petContext = (def: PetDef, baseChance: number, sourceBaseChance?: number): PetContext => ({
		id: def.id,
		rarity: def.rarity,
		tags: def.tags,
		baseChance,
		...(sourceBaseChance !== undefined ? { sourceBaseChance } : {})
	});

	function trueLuckFactor(pet: PetContext, injected: boolean, amounts: Record<string, number>) {
		let product = 1;
		let sum = 0;
		for (const type of data.trueLuck) {
			const amount = amounts[type.id];
			if (amount === undefined || amount === 1) continue;
			if (injected && !type.appliesToInjected) continue;
			if (!matchPet(type.pets, pet)) continue;
			if (type.stacking === 'multiply') product *= amount;
			else sum += amount - 1;
		}
		return product * (1 + sum);
	}

	function entryFor(
		def: PetDef,
		chance: number,
		extra: Partial<Entry> = {},
		sourceBaseChance?: number
	): Entry {
		return {
			pet: petContext(def, chance, sourceBaseChance),
			weight: chance,
			trueLuck: 1,
			def,
			exempt: new Set(),
			...extra
		};
	}

	function injectedEntries(egg: EggDef, ctx: EvalContext, present: Set<string>): Entry[] {
		const out: Entry[] = [];
		for (const inj of data.injections) {
			const ids =
				ctx.selection.injections?.[inj.id] ??
				(egg.infinity
					? []
					: inj.schedule
							.filter((entry) => isScheduled(entry, ctx.date) && matchEgg(entry.eggs, ctx))
							.map((entry) => entry.pet));
			for (const id of ids) {
				const injected = inj.pets.find((p) => p.id === id);
				if (!injected || present.has(id)) continue;
				present.add(id);
				out.push(
					entryFor(pets.get(injected.id)!, injected.chance, {
						injectedBy: inj.id,
						exempt: new Set([...(inj.exemptFrom ?? []), ...(injected.exemptFrom ?? [])])
					})
				);
			}
		}
		return out;
	}

	function regularEntries(egg: EggDef, ctx: EvalContext, view: CalculateView): Entry[] {
		const entries: Entry[] = egg.pets.map((e) => entryFor(pets.get(e.id)!, e.chance));
		entries.push(...injectedEntries(egg, ctx, new Set(egg.pets.map((e) => e.id))));
		const amounts = view.trueLuck ?? {};
		for (const e of entries) {
			e.trueLuck = trueLuckFactor(e.pet, e.injectedBy !== undefined, amounts);
			e.weight = e.pet.baseChance * e.trueLuck;
		}
		return entries;
	}

	function ruleStats(ruleList: PoolRuleDef[], entries: Entry[], ctx: EvalContext): number[][] {
		const cache = new Map<string, number>();
		return ruleList.map((rule) =>
			entries.map((entry) => {
				if (entry.exempt.has(rule.id) || !matchPet(rule.pets, entry.pet)) return NaN;
				const key = `${rule.stat}|${entry.pet.id}|${entry.pet.rarity}|${entry.pet.baseChance}`;
				let value = cache.get(key);
				if (value === undefined) {
					value = evaluateStat(getStat(rule.stat), { ...ctx, pet: entry.pet }).value;
					const cap = ctx.egg?.poolStatCaps?.[rule.stat];
					if (cap !== undefined) value = Math.min(value, cap);
					cache.set(key, value);
				}
				return value;
			})
		);
	}

	function applyRules(
		ruleList: PoolRuleDef[],
		entries: Entry[],
		statValues: number[][],
		multipliers: Record<string, number>
	): number[] {
		let chances = entries.map((e) => e.weight);
		ruleList.forEach((rule, r) => {
			const next = [...chances];
			let increase = 0;
			entries.forEach((_, i) => {
				const raw = statValues[r][i];
				if (Number.isNaN(raw)) return;
				let m = raw * (multipliers[rule.stat] ?? 1);
				if (rule.cap !== undefined) m = Math.min(rule.cap, m);
				if (rule.applyIfGreaterThan !== undefined && !(m > rule.applyIfGreaterThan)) return;
				next[i] = chances[i] * m;
				increase += next[i] - chances[i];
			});
			if (rule.redistributeTo && increase > 0) {
				const targets = entries
					.map((e, i) =>
						Number.isNaN(statValues[r][i]) && matchPet(rule.redistributeTo!, e.pet) ? i : -1
					)
					.filter((i) => i >= 0);
				for (const i of targets) next[i] = Math.max(0, next[i] - increase / targets.length);
			}
			chances = next;
		});
		const total = chances.reduce((a, b) => a + b, 0);
		return total > 0 ? chances.map((c) => c / total) : chances;
	}

	function infinityPool(egg: EggDef, ctx: EvalContext, states: PeriodicState[]) {
		const world = ctx.selection.infinityWorld;
		if (!world) throw new Error(`Egg "${egg.id}" needs selection.infinityWorld`);
		const weights = new Map<string, { weight: number; sourceBaseChance: number }>();
		for (const source of data.eggs) {
			if (source.infinityPool !== world) continue;
			for (const e of source.pets) {
				const current = weights.get(e.id);
				weights.set(e.id, {
					weight: (current?.weight ?? 0) + e.chance,
					sourceBaseChance: Math.min(current?.sourceBaseChance ?? Infinity, e.chance)
				});
			}
		}
		const byRarity = new Map<Rarity, { def: PetDef; weight: number; sourceBaseChance: number }[]>();
		for (const [id, { weight, sourceBaseChance }] of weights) {
			const def = pets.get(id)!;
			byRarity.set(def.rarity, [
				...(byRarity.get(def.rarity) ?? []),
				{ def, weight, sourceBaseChance }
			]);
		}
		const rows = egg.infinity!.rarities.filter((r) => byRarity.has(r.rarity));
		const rowTotal = rows.reduce((a, r) => a + r.chance, 0);
		const rowEntries: Entry[] = rows.map((r) => ({
			pet: { id: '', rarity: r.rarity, tags: [], baseChance: r.chance / rowTotal },
			weight: r.chance / rowTotal,
			trueLuck: 1,
			exempt: new Set()
		}));
		const injected = injectedEntries(egg, ctx, new Set(weights.keys()));
		const poolEntries = [...rowEntries, ...injected];
		const ruleList = egg.infinity!.rarityRules.map((id) => rules.get(id)!);
		const statValues = ruleList.length ? ruleStats(ruleList, poolEntries, ctx) : [];

		const entries: Entry[] = [];
		const perState: number[][] = states.map(() => []);
		rows.forEach((row, r) => {
			const group = byRarity.get(row.rarity)!;
			const groupTotal = group.reduce((a, p) => a + p.weight, 0);
			for (const { def, weight, sourceBaseChance } of group) {
				entries.push(
					entryFor(def, (rowEntries[r].pet.baseChance * weight) / groupTotal, {}, sourceBaseChance)
				);
			}
		});
		entries.push(...injected);
		states.forEach((state, s) => {
			const poolChances = applyRules(ruleList, poolEntries, statValues, state.multipliers);
			rows.forEach((row, r) => {
				const group = byRarity.get(row.rarity)!;
				const groupTotal = group.reduce((a, p) => a + p.weight, 0);
				for (const { weight } of group) perState[s].push((poolChances[r] * weight) / groupTotal);
			});
			perState[s].push(...poolChances.slice(rows.length));
		});
		return { entries, perState };
	}

	function calculateEgg(eggId: string, selection: Selection, view: CalculateView = {}): EggResult {
		const parent = getEgg(eggId);
		const egg = effectiveEgg(parent, view.state);
		const ctx = baseContext(selection, egg);
		if (egg.infinity && view.trueLuck && Object.values(view.trueLuck).some((a) => a !== 1))
			throw new Error('True Luck is not supported on Infinity Eggs');
		const activePeriodic = data.mechanics.periodic.filter((p) => checkCondition(p.when, ctx));
		const states = batchStates(activePeriodic, selection.eggsPerHatch ?? 1);

		let entries: Entry[];
		let perState: number[][];
		if (egg.infinity) {
			({ entries, perState } = infinityPool(egg, ctx, states));
		} else {
			entries = regularEntries(egg, ctx, view);
			const statValues = ruleStats(data.poolRules, entries, ctx);
			perState = states.map((s) => applyRules(data.poolRules, entries, statValues, s.multipliers));
		}

		const variantIds = data.variants.map((v) => v.id);
		const combos = variantCombos(variantIds);
		const guarantees = activePeriodic.filter((p) => p.effect.type === 'guaranteeVariant');

		const enabled = data.variants.map((v) => !v.optIn || view.variants?.[v.id] === true);
		const variantInfo: Record<string, VariantInfo> = {};
		data.variants.forEach((v, k) => {
			variantInfo[v.id] = { enabled: enabled[k] };
		});

		const petResults: PetResult[] = entries.map((entry, i) => {
			const pctx: EvalContext = { ...ctx, pet: entry.pet };
			const overrides: Record<string, string> = {};
			const fixed = new Set<number>();
			const available = data.variants.map((v, k) => {
				if (!enabled[k]) return false;
				if (v.eligible !== 'all' && !matchPet(v.eligible, entry.pet)) return false;
				const override = v.overrides?.find((o) => matchPet(o.pets, entry.pet));
				if (override) {
					if (!override.ignoresRequires && !checkCondition(v.requires, pctx)) return false;
					overrides[v.id] = override.id;
					fixed.add(k);
					return true;
				}
				return checkCondition(v.requires, pctx);
			});
			const baseVariant = data.variants.map((v, k) => {
				if (!available[k]) return 0;
				if (fixed.has(k)) return v.overrides!.find((o) => o.id === overrides[v.id])!.chance;
				const rarityBase = v.baseByRarity ? (v.baseByRarity[entry.pet.rarity] ?? 0) : 1;
				return evaluateStat(getStat(v.chanceStat), pctx).value * rarityBase;
			});

			let chance = 0;
			const comboTotals = new Map<string, number>(combos.map((c) => [c.join('-'), 0]));
			states.forEach((state, s) => {
				const p = perState[s][i] * state.weight;
				chance += p;
				const vc = data.variants.map((v, k) => {
					const m = fixed.has(k) ? 1 : (state.multipliers[v.chanceStat] ?? 1);
					let c = clamp(baseVariant[k] * m, 0, 1);
					for (const g of guarantees) {
						if (g.effect.type === 'guaranteeVariant' && g.effect.variant === v.id && available[k]) {
							c = applyGuarantee(c, g.every);
						}
					}
					return c;
				});
				for (const combo of combos) {
					const key = combo.join('-');
					const product = combo.reduce((acc, id) => acc * vc[variantIds.indexOf(id)], 1);
					comboTotals.set(key, comboTotals.get(key)! + p * product);
				}
			});

			const variantChances: Record<string, number> = {};
			for (const id of variantIds)
				variantChances[id] = chance > 0 ? comboTotals.get(id)! / chance : 0;
			const def = entry.def!;
			return {
				id: def.id,
				name: def.name,
				rarity: def.rarity,
				tags: def.tags,
				baseChance: entry.pet.baseChance,
				...(entry.injectedBy ? { injectedBy: entry.injectedBy } : {}),
				chance,
				variantChances,
				combos: Object.fromEntries(comboTotals),
				...(Object.keys(overrides).length ? { variantOverrides: overrides } : {}),
				trueLuck: entry.trueLuck
			};
		});

		const eggStats: Record<string, number> = {};
		for (const stat of data.stats) eggStats[stat.id] = evaluateStat(stat, ctx).value;
		return {
			egg: parent.id,
			...(view.state !== undefined ? { state: view.state } : {}),
			variants: variantInfo,
			stats: eggStats,
			pets: petResults,
			states
		};
	}

	return {
		data,
		evaluateStat(statId, selection, context = {}) {
			const egg = context.egg ? effectiveEgg(getEgg(context.egg), context.state) : undefined;
			const ctx = baseContext(selection, egg);
			if (context.pet) {
				const def = requiredLookup(pets, context.pet, 'pet');
				const baseChance = egg?.pets.find((e) => e.id === def.id)?.chance ?? NaN;
				ctx.pet = petContext(def, baseChance);
			}
			return evaluateStat(getStat(statId), ctx);
		},
		evaluateStatForEggDef(statId, selection, egg, options) {
			const ctx = baseContext(selection, egg);
			if (options?.rarityEgg)
				ctx.eggRarities = baseContext(selection, options.rarityEgg).eggRarities;
			return evaluateStat(getStat(statId), ctx, options);
		},
		activeSources(selection) {
			return [...resolveSources(data, selection).keys()];
		},
		calculateEgg,
		eggsPerSecond(selection, eggId) {
			const ctx = baseContext(selection, eggId ? getEgg(eggId) : undefined);
			const speed = evaluateStat(getStat('hatchSpeed'), ctx).value;
			return (speed * (selection.eggsPerHatch ?? 1)) / data.mechanics.hatch.baseSeconds;
		}
	};
}
