import { checkCondition, matchEgg, matchPet, type ActiveSource, type EvalContext } from './context';
import type { Contribution, EffectDef, StatDef, StatResult, ValueSpec } from './types';
import { clamp } from '#lib/utils.js';

export function resolveValue(value: ValueSpec, source: ActiveSource): number | undefined {
	if (typeof value === 'number') return value;
	if ('byLevel' in value)
		return source.level === undefined ? undefined : value.byLevel[source.level];
	if ('perCount' in value) return value.perCount * source.count;
	const { from, to } = value.lerp;
	const t = clamp((source.count - from[0]) / (to[0] - from[0]), 0, 1);
	return from[1] + t * (to[1] - from[1]);
}

function effectApplies(effect: EffectDef, source: ActiveSource, ctx: EvalContext): boolean {
	if (effect.minLevel !== undefined) {
		const min = source.def.levels?.findIndex((l) => l.id === effect.minLevel) ?? -1;
		if (source.levelIndex < min) return false;
	}
	if (effect.minCount !== undefined && source.count < effect.minCount) return false;
	if (effect.option !== undefined && !source.options.includes(effect.option)) return false;
	if (!matchEgg(effect.eggs, ctx)) return false;
	if (effect.pets && !matchPet(effect.pets, ctx.pet)) return false;
	return checkCondition(effect.when, ctx);
}

export function collectContributions(statId: string, ctx: EvalContext): Contribution[] {
	const out: Contribution[] = [];
	for (const source of ctx.active.values()) {
		for (const effect of source.def.effects) {
			if (effect.stat !== statId || !effectApplies(effect, source, ctx)) continue;
			const value = resolveValue(effect.value, source);
			if (value === undefined) continue;
			out.push({ source: source.def.id, stage: effect.stage, value: value * source.factor });
		}
	}
	return out;
}

export interface EvaluateOptions {
	excludeStages?: string[];
	unscaled?: boolean;
}

export function evaluateStat(
	stat: StatDef,
	ctx: EvalContext,
	options: EvaluateOptions = {}
): StatResult {
	const contributions = collectContributions(stat.id, ctx);
	const manual = ctx.selection.manualStats?.[stat.id];
	const scale = options.unscaled ? 1 : (stat.scale ?? 1);
	let value = manual !== undefined ? manual / (stat.scale ?? 1) : stat.initial;
	const stages = stat.stages.filter(
		(s) =>
			!options.excludeStages?.includes(s.id) &&
			(manual === undefined || ctx.manualKeepStages?.[stat.id]?.includes(s.id))
	);
	for (const stage of stages) {
		const values = contributions.filter((c) => c.stage === stage.id).map((c) => c.value);
		switch (stage.op) {
			case 'add':
				value += values.reduce((a, b) => a + b, 0);
				break;
			case 'multiply':
				value *= values.reduce((a, b) => a * b, 1);
				break;
			case 'divide':
				value /= values.reduce((a, b) => a * b, 1);
				break;
			case 'multiplyBySum': {
				const sum = values.reduce((a, b) => a + b, stage.initial ?? 0);
				if (stage.applyIfGreaterThan === undefined || sum > stage.applyIfGreaterThan) value *= sum;
				break;
			}
			case 'divideBySum':
				value /= values.reduce((a, b) => a + b, stage.initial ?? 0);
				break;
		}
	}
	return { value: value * scale, contributions };
}
