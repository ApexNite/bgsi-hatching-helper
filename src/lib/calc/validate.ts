import { RARITIES } from './types';
import type { Condition, EggTarget, GameData, PetSelector, SourceDef, ValueSpec } from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const positive = (n: number) => Number.isFinite(n) && n > 0;
const positiveChance = (n: number) => n > 0 && n <= 1;

export function validateGameData(data: GameData): string[] {
	const errors: string[] = [];
	const err = (where: string, msg: string) => errors.push(`${where}: ${msg}`);

	const unique = (kind: string, ids: string[]) => {
		const seen = new Set<string>();
		for (const id of ids) {
			if (!id) err(kind, 'empty id');
			if (seen.has(id)) err(kind, `duplicate id "${id}"`);
			seen.add(id);
		}
		return seen;
	};

	const petIds = unique(
		'pets',
		data.pets.map((p) => p.id)
	);
	const eggIds = unique(
		'eggs',
		data.eggs.map((e) => e.id)
	);
	const worldIds = unique(
		'worlds',
		data.worlds.map((w) => w.id)
	);
	const petTags = unique(
		'tags.pets',
		data.tags.pets.map((t) => t.id)
	);
	const eggTags = unique(
		'tags.eggs',
		data.tags.eggs.map((t) => t.id)
	);
	const statIds = unique(
		'stats',
		data.stats.map((s) => s.id)
	);
	const sourceIds = unique(
		'sources',
		data.sources.map((s) => s.id)
	);
	const ruleIds = unique(
		'pool-rules',
		data.poolRules.map((r) => r.id)
	);
	const variantIds = unique(
		'variants',
		data.variants.map((v) => v.id)
	);
	const slotIds = unique(
		'slots',
		data.slots.map((s) => s.id)
	);
	unique(
		'mechanics.periodic',
		data.mechanics.periodic.map((p) => p.id)
	);
	unique(
		'injections',
		data.injections.map((i) => i.id)
	);
	unique(
		'true-luck',
		data.trueLuck.map((t) => t.id)
	);
	unique(
		'super-enchants',
		data.superEnchants.map((e) => e.id)
	);

	const stats = new Map(data.stats.map((s) => [s.id, s]));
	const sources = new Map(data.sources.map((s) => [s.id, s]));
	const rarities = new Set<string>(RARITIES);

	const checkIds = (where: string, ids: string[] | undefined, known: Set<string>, kind: string) => {
		for (const id of ids ?? []) if (!known.has(id)) err(where, `unknown ${kind} "${id}"`);
	};

	const checkEggs = (where: string, target: EggTarget | undefined, allowSlot = true) => {
		if (target === 'all') return;
		if (!target || typeof target !== 'object')
			return err(where, 'egg target must be "all" or a selector');
		const keys = Object.keys(target);
		if (keys.length === 0) err(where, 'empty egg selector; use "all" to target every egg');
		for (const key of keys) {
			if (!['ids', 'tags', 'worlds', 'slot'].includes(key))
				err(where, `unknown egg selector key "${key}"`);
		}
		checkIds(where, target.ids, eggIds, 'egg');
		checkIds(where, target.tags, eggTags, 'egg tag');
		checkIds(where, target.worlds, worldIds, 'world');
		if (target.slot !== undefined) {
			if (!allowSlot) err(where, 'slots cannot be used here');
			else if (!slotIds.has(target.slot)) err(where, `unknown slot "${target.slot}"`);
		}
	};

	const checkPets = (where: string, sel: PetSelector | undefined) => {
		if (sel === undefined) return;
		const keys = Object.keys(sel);
		if (keys.length === 0) err(where, 'empty pet selector; omit it to target every pet');
		for (const key of keys) {
			if (!['ids', 'rarities', 'tags', 'excludeTags', 'maxBaseChance'].includes(key)) {
				err(where, `unknown pet selector key "${key}"`);
			}
		}
		checkIds(where, sel.ids, petIds, 'pet');
		checkIds(where, sel.rarities, rarities, 'rarity');
		checkIds(where, sel.tags, petTags, 'pet tag');
		checkIds(where, sel.excludeTags, petTags, 'pet tag');
	};

	const checkLevel = (where: string, sourceId: string, level: string) => {
		const source = sources.get(sourceId);
		if (!source) return err(where, `unknown source "${sourceId}"`);
		if (!source.levels?.some((l) => l.id === level))
			err(where, `source "${sourceId}" has no level "${level}"`);
	};

	const checkCondition = (where: string, c: Condition | undefined) => {
		if (!c) return;
		if (Object.keys(c).length === 0) err(where, 'empty condition');
		checkIds(where, c.sourcesActive, sourceIds, 'source');
		checkIds(where, c.sourcesInactive, sourceIds, 'source');
		for (const [id, level] of Object.entries(c.minLevels ?? {})) checkLevel(where, id, level);
		for (const id of Object.keys(c.minCounts ?? {})) {
			if (!sources.get(id)?.count) err(where, `minCounts source "${id}" has no count`);
		}
		if (c.eggs) checkEggs(where, c.eggs);
		checkPets(where, c.pets);
		checkIds(where, c.eggContainsRarities, rarities, 'rarity');
		for (const d of c.weekdays ?? [])
			if (!Number.isInteger(d) || d < 0 || d > 6) err(where, `bad weekday ${d}`);
		for (const d of c.dates ?? []) if (!DATE_RE.test(d)) err(where, `bad date "${d}"`);
		if (c.anyOf) {
			if (c.anyOf.length === 0) err(where, 'anyOf must not be empty');
			c.anyOf.forEach((sub, i) => checkCondition(`${where}.anyOf[${i}]`, sub));
		}
	};

	const checkValue = (where: string, source: SourceDef, value: ValueSpec) => {
		if (typeof value === 'number') {
			if (!Number.isFinite(value)) err(where, 'value must be finite');
		} else if ('byLevel' in value) {
			if (!source.levels) err(where, 'byLevel requires the source to declare levels');
			for (const [level, n] of Object.entries(value.byLevel)) {
				if (!source.levels?.some((l) => l.id === level)) err(where, `unknown level "${level}"`);
				if (!Number.isFinite(n)) err(where, `value for "${level}" must be finite`);
			}
		} else if ('perCount' in value) {
			if (!source.count) err(where, 'perCount requires the source to declare a count');
			if (!Number.isFinite(value.perCount)) err(where, 'perCount must be finite');
		} else if ('lerp' in value) {
			if (!source.count) err(where, 'lerp requires the source to declare a count');
			if (![...value.lerp.from, ...value.lerp.to].every(Number.isFinite))
				err(where, 'lerp endpoints must be finite');
			if (value.lerp.from[0] >= value.lerp.to[0])
				err(where, 'lerp.from count must be below lerp.to count');
		} else {
			err(where, 'unknown value spec');
		}
	};

	for (const pet of data.pets) {
		if (!rarities.has(pet.rarity)) err(`pet ${pet.id}`, `unknown rarity "${pet.rarity}"`);
		checkIds(`pet ${pet.id}`, pet.tags, petTags, 'pet tag');
	}

	const ruleById = new Map(data.poolRules.map((r) => [r.id, r]));
	const poolRuleStats = new Set(data.poolRules.map((r) => r.stat));
	for (const egg of data.eggs) {
		const where = `egg ${egg.id}`;
		if (egg.releaseDate !== undefined && !DATE_RE.test(egg.releaseDate))
			err(where, `bad release date "${egg.releaseDate}"`);
		if (egg.disabled !== undefined && typeof egg.disabled !== 'boolean')
			err(where, 'disabled must be a boolean');
		if (egg.poolStatCaps !== undefined) {
			for (const [stat, cap] of Object.entries(egg.poolStatCaps)) {
				if (!statIds.has(stat)) err(where, `unknown stat "${stat}" in poolStatCaps`);
				else if (!poolRuleStats.has(stat)) err(where, `stat "${stat}" has no pool rule to cap`);
				if (!Number.isFinite(cap) || cap < 1)
					err(where, `poolStatCaps.${stat} must be a finite multiplier of at least 1`);
			}
		}
		checkIds(where, egg.tags, eggTags, 'egg tag');
		if (egg.world && !worldIds.has(egg.world)) err(where, `unknown world "${egg.world}"`);
		if (egg.infinityPool && !worldIds.has(egg.infinityPool))
			err(where, `unknown world "${egg.infinityPool}"`);
		for (const entry of egg.pets) {
			if (!petIds.has(entry.id)) err(where, `unknown pet "${entry.id}"`);
			if (!positiveChance(entry.chance)) err(where, `pet "${entry.id}" chance must be in (0, 1]`);
		}
		if (egg.states) {
			unique(
				`${where} states`,
				egg.states.map((s) => s.id)
			);
			if (egg.infinity) err(where, 'infinity eggs cannot have states');
		}
		for (const state of egg.states ?? []) {
			const at = `${where} state ${state.id}`;
			if (state.id.includes(':')) err(at, 'state ids cannot contain ":"');
			if (typeof state.matchesEggId !== 'boolean') err(at, 'matchesEggId must be true or false');
			checkIds(at, state.tags, eggTags, 'egg tag');
			if (state.pets.length === 0) err(at, 'state has no pets');
			for (const entry of state.pets) {
				if (!petIds.has(entry.id)) err(at, `unknown pet "${entry.id}"`);
				if (!positiveChance(entry.chance)) err(at, `pet "${entry.id}" chance must be in (0, 1]`);
			}
		}
		if (egg.infinity) {
			if (egg.pets.length)
				err(where, 'an infinity egg builds its pool from other eggs; pets must be empty');
			for (const r of egg.infinity.rarities) {
				if (!rarities.has(r.rarity)) err(where, `unknown rarity "${r.rarity}"`);
				if (!(r.chance >= 0 && r.chance <= 1))
					err(where, `Infinity rarity "${r.rarity}" chance must be in [0, 1]`);
			}
			for (const id of egg.infinity.rarityRules) {
				const rule = ruleById.get(id);
				if (!rule) err(where, `unknown pool rule "${id}"`);
				else if (Object.keys(rule.pets).some((k) => k !== 'rarities')) {
					err(where, `rarity rule "${id}" may only select by rarities`);
				}
			}
		} else if (egg.pets.length === 0) {
			err(where, 'egg has no pets');
		}
	}

	for (const stat of data.stats) {
		if (!Number.isFinite(stat.initial)) err(`stat ${stat.id}`, 'initial must be finite');
		if (stat.scale !== undefined && !positive(stat.scale))
			err(`stat ${stat.id}`, 'scale must be finite and positive');
		unique(
			`stat ${stat.id} stages`,
			stat.stages.map((s) => s.id)
		);
		for (const stage of stat.stages) {
			if (stage.initial !== undefined && !Number.isFinite(stage.initial))
				err(`stat ${stat.id} stage ${stage.id}`, 'initial must be finite');
			if (!['add', 'multiply', 'divide', 'multiplyBySum', 'divideBySum'].includes(stage.op)) {
				err(`stat ${stat.id}`, `unknown op "${stage.op}"`);
			}
		}
	}

	for (const source of data.sources) {
		const where = `source ${source.id}`;
		if (source.levels)
			unique(
				`${where} levels`,
				source.levels.map((l) => l.id)
			);
		if (source.levels && source.count) err(where, 'a source cannot have both levels and a count');
		if (source.options) {
			unique(
				`${where} options`,
				source.options.map((o) => o.id)
			);
			if (source.levels || source.count)
				err(where, 'options cannot be combined with levels or a count');
		}
		checkIds(where, source.overrides, sourceIds, 'source');
		for (const s of source.scales ?? []) {
			if (!sourceIds.has(s.source)) err(where, `unknown scaled source "${s.source}"`);
			if (!Number.isFinite(s.factor)) err(where, `scale factor for "${s.source}" must be finite`);
		}
		if (!Array.isArray(source.effects)) err(where, 'effects must be an array');
		source.effects?.forEach((effect, i) => {
			const at = `${where} effect[${i}]`;
			const stat = stats.get(effect.stat);
			if (!stat) err(at, `unknown stat "${effect.stat}"`);
			else if (!stat.stages.some((s) => s.id === effect.stage)) {
				err(at, `stat "${effect.stat}" has no stage "${effect.stage}"`);
			}
			checkEggs(at, effect.eggs);
			checkPets(at, effect.pets);
			checkValue(at, source, effect.value);
			if (effect.minLevel !== undefined) checkLevel(at, source.id, effect.minLevel);
			if (effect.minCount !== undefined && !source.count) err(at, 'minCount requires a count');
			if (effect.option !== undefined && !source.options?.some((o) => o.id === effect.option))
				err(at, `unknown option "${effect.option}"`);
			checkCondition(at, effect.when);
		});
	}

	for (const rule of data.poolRules) {
		if (!statIds.has(rule.stat)) err(`pool rule ${rule.id}`, `unknown stat "${rule.stat}"`);
		checkPets(`pool rule ${rule.id}`, rule.pets);
		checkPets(`pool rule ${rule.id} redistributeTo`, rule.redistributeTo);
	}

	for (const variant of data.variants) {
		const where = `variant ${variant.id}`;
		if (!statIds.has(variant.chanceStat)) err(where, `unknown stat "${variant.chanceStat}"`);
		if (variant.eligible !== 'all') checkPets(where, variant.eligible);
		checkIds(where, Object.keys(variant.baseByRarity ?? {}), rarities, 'rarity');
		checkCondition(where, variant.requires);
		if (variant.optIn !== undefined && typeof variant.optIn !== 'boolean')
			err(where, 'optIn must be a boolean');
		unique(
			`${where} availability`,
			(variant.availability ?? []).map((a) => a.id)
		);
		for (const a of variant.availability ?? []) {
			if (!a.when) err(`${where} availability ${a.id}`, 'needs a when condition');
			checkCondition(`${where} availability ${a.id}`, a.when);
		}
		unique(
			`${where} overrides`,
			(variant.overrides ?? []).map((o) => o.id)
		);
		for (const o of variant.overrides ?? []) {
			const at = `${where} override ${o.id}`;
			if (!o.pets) err(at, 'needs a pet selector');
			checkPets(at, o.pets);
			if (!(o.chance >= 0 && o.chance <= 1)) err(at, 'chance must be between 0 and 1');
			if (typeof o.ignoresRequires !== 'boolean') err(at, 'ignoresRequires must be true or false');
		}
	}

	for (const slot of data.slots) {
		checkEggs(`slot ${slot.id}`, slot.eligible, false);
		if (!(slot.max >= 1)) err(`slot ${slot.id}`, 'max must be at least 1');
	}

	if (!positive(data.mechanics.hatch.baseSeconds))
		err('mechanics.hatch', 'baseSeconds must be finite and positive');
	if (
		!Number.isSafeInteger(data.mechanics.hatch.maxEggsPerHatch) ||
		data.mechanics.hatch.maxEggsPerHatch < 1
	)
		err('mechanics.hatch', 'maxEggsPerHatch must be a positive whole number');
	for (const p of data.mechanics.periodic) {
		const where = `periodic ${p.id}`;
		if (!Number.isInteger(p.every) || p.every < 1) err(where, 'every must be a positive integer');
		checkCondition(where, p.when);
		if (p.trigger === 'batch' && !['oneEgg', 'allEggs'].includes(p.affects as string))
			err(where, 'batch mechanics need affects: "oneEgg" or "allEggs"');
		if (p.trigger !== 'batch' && p.affects !== undefined)
			err(where, 'affects is only for batch mechanics');
		if (p.effect.type === 'multiplyStat') {
			if (!statIds.has(p.effect.stat)) err(where, `unknown stat "${p.effect.stat}"`);
			if (!positive(p.effect.value)) err(where, 'stat multiplier must be finite and positive');
		}
		if (p.effect.type === 'guaranteeVariant' && !variantIds.has(p.effect.variant)) {
			err(where, `unknown variant "${p.effect.variant}"`);
		}
	}

	for (const inj of data.injections) {
		const where = `injection ${inj.id}`;
		const injected = new Set(inj.pets.map((p) => p.id));
		checkIds(where, [...injected], petIds, 'pet');
		checkIds(where, inj.exemptFrom, ruleIds, 'pool rule');
		for (const p of inj.pets) {
			checkIds(where, p.exemptFrom, ruleIds, 'pool rule');
			if (!positiveChance(p.chance)) err(where, `pet "${p.id}" chance must be in (0, 1]`);
		}
		inj.schedule.forEach((entry, i) => {
			const at = `${where} schedule[${i}]`;
			if (!injected.has(entry.pet)) err(at, `pet "${entry.pet}" is not listed in pets`);
			if ((entry.date === undefined) === (entry.weekday === undefined))
				err(at, 'needs exactly one of date or weekday');
			if (entry.date !== undefined && !DATE_RE.test(entry.date))
				err(at, `bad date "${entry.date}"`);
			if (entry.weekday !== undefined && !(entry.weekday >= 0 && entry.weekday <= 6))
				err(at, 'bad weekday');
			checkEggs(at, entry.eggs);
		});
	}

	for (const t of data.trueLuck) {
		const where = `true-luck ${t.id}`;
		if (!t.pets) err(where, 'needs a pet selector');
		checkPets(where, t.pets);
		if (!['multiply', 'add'].includes(t.stacking))
			err(where, 'stacking must be "multiply" or "add"');
		if (typeof t.appliesToInjected !== 'boolean')
			err(where, 'appliesToInjected must be true or false');
	}

	for (const e of data.superEnchants) {
		const where = `super-enchant ${e.id}`;
		if (!positive(e.weight)) err(where, 'weight must be finite and positive');
		if (!e.family) err(where, 'needs a family');
		if (stats.has(e.effect.stat) && !sources.has(e.id))
			err(where, `affects calc stat "${e.effect.stat}" but has no source with the same id`);
	}

	const menu = data.menuDisplay;
	if (!worldIds.has(menu.fallbackWorld))
		err('menu-display', `unknown fallbackWorld "${menu.fallbackWorld}"`);
	unique(
		'menu-display.lines',
		menu.lines.map((l) => l.id)
	);
	const formats = ['percentAboveOne', 'multiplier', 'oneIn', 'percent'];
	for (const line of menu.lines) {
		const where = `menu-display ${line.id}`;
		const stat = stats.get(line.stat);
		if (!stat) {
			err(where, `unknown stat "${line.stat}"`);
			continue;
		}
		if (!formats.includes(line.format?.type)) err(where, 'unknown format type');
		for (const stage of line.excludeStages ?? []) {
			if (!stat.stages.some((s) => s.id === stage)) err(where, `unknown stage "${stage}"`);
		}
		for (const [world, egg] of Object.entries(line.eggByWorld ?? {})) {
			if (!worldIds.has(world)) err(where, `unknown world "${world}"`);
			if (!eggIds.has(egg)) err(where, `unknown egg "${egg}"`);
		}
	}

	return errors;
}

export function assertValidGameData(data: GameData): void {
	const errors = validateGameData(data);
	if (errors.length) throw new Error(`Invalid game data:\n${errors.join('\n')}`);
}
